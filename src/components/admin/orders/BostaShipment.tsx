import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Truck } from "lucide-react";
import { toast } from "sonner";
import { ErrorState, SetupNotice } from "@/components/admin/ui";
import { AdminApiError, errorMessage, isSetupMissing } from "@/lib/admin/api";
import { formatOrderDate, type AdminOrder } from "@/lib/admin/orders";
import {
  bookShipment,
  checkShipment,
  clearShipment,
  downloadLabel,
  fetchDistricts,
  fetchShipment,
  type BookingForm,
  type District,
  type Shipment,
} from "@/lib/admin/shipments";
import { PARCEL_SIZES } from "../../../../shared/parcel-sizes.js";

const CAN_BOOK = ["confirmed", "processing"];

/** The Bosta part of an order: book it once, print its label, or sort out a booking that went wrong. */
export default function BostaShipment({ order, canWrite }: { order: AdminOrder; canWrite: boolean }) {
  const qc = useQueryClient();
  const key = ["admin-shipment", order.id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchShipment(order.id),
    retry: false,
    refetchOnWindowFocus: true,
    // Another tab may be booking it. After a minute without an answer the server calls it unsure.
    refetchInterval: (q) => (q.state.data?.shipment?.state === "booking" ? 10_000 : false),
  });
  const [busy, setBusy] = useState("");

  async function run(name: string, action: () => Promise<{ shipment: Shipment | null } | void>, done?: (s: Shipment | null) => void) {
    if (busy) return;
    setBusy(name);
    try {
      const res = await action();
      if (res) {
        qc.setQueryData(key, { configured: true, shipment: res.shipment });
        done?.(res.shipment);
      }
    } catch (err) {
      toast.error(errorMessage(err));
      // Whatever went wrong, show what is recorded now. A lost answer may still be a real booking.
      if (name !== "label") await query.refetch();
    } finally {
      setBusy("");
    }
  }

  if (query.isPending) return <div className="h-10 animate-pulse bg-secondary" aria-label="Loading the Bosta booking" />;
  if (query.error) {
    return isSetupMissing(query.error) ? (
      <SetupNotice title="Bosta booking isn't set up yet" migration={String((query.error as AdminApiError).data?.migration)} />
    ) : (
      <ErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} />
    );
  }

  const { configured, shipment } = query.data;
  const over = order.status === "cancelled";

  if (shipment?.state === "booked") {
    return (
      <div className="space-y-3 text-sm">
        <p>
          Booked with Bosta. Tracking number <strong className="num select-all">{shipment.trackingNumber}</strong>
          <span className="block text-xs text-muted-foreground" dir="auto">{shipment.district}</span>
        </p>
        {shipment.progress ? (
          <p>
            Bosta says: <span className="font-medium">{shipment.progress}</span>
            {shipment.progressAt ? <span className="num text-xs text-muted-foreground"> · {formatOrderDate(shipment.progressAt, true)}</span> : null}
          </p>
        ) : null}
        {shipment.problem ? (
          <p role="alert" className="text-amber-300">
            Needs you: <bdi>{shipment.problem}</bdi>
            {shipment.tries ? ` Tries so far: ${shipment.tries}.` : ""}
          </p>
        ) : null}
        {over ? <p role="alert" className="text-amber-300">This order is cancelled, but the booking isn't. Cancel it in Bosta's dashboard too.</p> : null}
        {canWrite ? (
          <>
            {over ? null : (
              <div className="flex flex-wrap gap-2">
                {(["A4", "A6"] as const).map((paper) => (
                  <button key={paper} type="button" className="adm-btn coarse:h-11" disabled={Boolean(busy)} onClick={() => run("label", () => downloadLabel(order.id, order.order_code, paper))}>
                    <Download className="h-4 w-4" aria-hidden="true" /> {paper} label
                  </button>
                ))}
              </div>
            )}
            <RemoveBooking busy={busy === "clear"} onRemove={() => run("clear", () => clearShipment(order.id, shipment.trackingNumber), () => toast.success("Booking removed from this order"))} />
          </>
        ) : null}
      </div>
    );
  }

  if (shipment?.state === "booking") {
    return <p className="text-sm" role="status">Being booked with Bosta right now. This updates by itself.</p>;
  }

  if (shipment?.state === "unsure") {
    return (
      <div className="space-y-3 text-sm">
        <p role="alert" className="text-amber-300">
          Bosta didn't answer, so this may or may not be booked. Check before you do anything else. In Bosta's dashboard it would be under{" "}
          <span className="num select-all">{shipment.reference}</span>.
        </p>
        {canWrite ? (
          <>
            <button
              type="button"
              className="adm-btn-primary coarse:h-11"
              disabled={Boolean(busy)}
              onClick={() => run("check", () => checkShipment(order.id), (s) => (s?.state === "booked" ? toast.success("It was booked") : toast.message("It wasn't booked")))}
            >
              {busy === "check" ? "Checking…" : "Check with Bosta"}
            </button>
            <RemoveBooking unsure busy={busy === "clear"} onRemove={() => run("clear", () => clearShipment(order.id, null))} />
          </>
        ) : null}
      </div>
    );
  }

  if (over || order.status === "completed" || order.status === "shipped") {
    return <p className="text-sm text-muted-foreground">Not booked from here.</p>;
  }
  if (!configured) {
    return (
      <p className="text-sm text-muted-foreground">
        To book from here, add your Bosta key to Netlify as <code className="text-foreground">BOSTA_API_KEY</code>. Until then, book in Bosta's dashboard.
      </p>
    );
  }
  if (!CAN_BOOK.includes(order.status)) {
    return <p className="text-sm text-muted-foreground">You can book it once the order is confirmed.</p>;
  }
  if (!canWrite) return <p className="text-sm text-muted-foreground">Not booked yet.</p>;

  return (
    <>
      {shipment?.state === "failed" ? (
        <p role="alert" className="mb-3 text-sm text-destructive">Not booked. {shipment.error}</p>
      ) : null}
      <Booking
        order={order}
        busy={busy === "book"}
        onBook={(form) =>
          run("book", () => bookShipment(order.id, form), (s) => (s?.state === "booked" ? toast.success(`${order.order_code} booked with Bosta`) : undefined))
        }
      />
    </>
  );
}

function RemoveBooking({ unsure, busy, onRemove }: { unsure?: boolean; busy: boolean; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="flex min-h-9 cursor-pointer items-center underline underline-offset-4 hover:text-foreground coarse:min-h-11">{unsure ? "Can't check? Clear this booking" : "Need to book it again?"}</summary>
      <label className="flex items-start gap-2 py-2 text-sm text-foreground">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        {unsure ? "I looked in Bosta's dashboard and this order has no active booking" : "I've cancelled this booking in Bosta's dashboard"}
      </label>
      <button type="button" className="adm-btn-danger coarse:h-11" disabled={!sure || busy} onClick={onRemove}>
        {busy ? "Removing…" : "Remove the booking here"}
      </button>
    </details>
  );
}

function districtLabel(d: District) {
  return d.ar && d.ar !== d.name ? `${d.name} · ${d.ar}` : d.name;
}

function Booking({ order, busy, onBook }: { order: AdminOrder; busy: boolean; onBook: (form: BookingForm) => void }) {
  const [open, setOpen] = useState(false);
  const address = order.shipping?.address;
  const [form, setForm] = useState<BookingForm>({
    districtId: "",
    size: "",
    phone: order.customer_phone || "",
    line1: address?.line1 || "",
    line2: address?.line2 || "",
    paidInFull: false,
  });
  const [everywhere, setEverywhere] = useState(false);
  const list = useQuery({
    queryKey: ["admin-districts", order.id],
    queryFn: () => fetchDistricts(order.id),
    enabled: open,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const all = list.data?.districts || [];
  const inArea = all.filter((d) => d.area === address?.city);
  const showAll = everywhere || inArea.length === 0;
  const shown = showAll ? all : inArea;
  // Many areas are a single district.
  const districtId = form.districtId || (inArea.length === 1 ? inArea[0].id : "");
  const set = (patch: Partial<BookingForm>) => setForm((f) => ({ ...f, ...patch }));

  if (!open) {
    return (
      <button type="button" className="adm-btn-primary coarse:h-11" onClick={() => setOpen(true)}>
        <Truck className="h-4 w-4" aria-hidden="true" /> Book with Bosta…
      </button>
    );
  }
  if (list.isPending) return <p className="text-sm text-muted-foreground" role="status">Loading Bosta's districts…</p>;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} retrying={list.isFetching} />;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onBook({ ...form, districtId });
      }}
    >
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="b-district" className="adm-label">District in {showAll ? address?.governorate : address?.city}</label>
          <select id="b-district" required className="adm-input coarse:h-11" value={districtId} onChange={(e) => set({ districtId: e.target.value })}>
            <option value="">Choose the district</option>
            {showAll
              ? [...new Set(shown.map((d) => d.area))].map((area) => (
                  <optgroup key={area} label={area}>
                    {shown.filter((d) => d.area === area).map((d) => <option key={d.id} value={d.id}>{districtLabel(d)}</option>)}
                  </optgroup>
                ))
              : shown.map((d) => <option key={d.id} value={d.id}>{districtLabel(d)}</option>)}
          </select>
          {inArea.length > 0 ? (
            <label className="mt-1 flex min-h-9 items-center gap-2 text-xs text-muted-foreground coarse:min-h-11">
              <input type="checkbox" className="h-4 w-4" checked={everywhere} onChange={(e) => { setEverywhere(e.target.checked); set({ districtId: "" }); }} />
              Show all of {address?.governorate}
            </label>
          ) : null}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="b-line1" className="adm-label">Street and building</label>
          <input id="b-line1" required minLength={6} maxLength={300} dir="auto" className="adm-input coarse:h-11" value={form.line1} onChange={(e) => set({ line1: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="b-line2" className="adm-label">Floor, flat or landmark (optional)</label>
          <input id="b-line2" maxLength={300} dir="auto" className="adm-input coarse:h-11" value={form.line2} onChange={(e) => set({ line2: e.target.value })} />
        </div>
        <div>
          <label htmlFor="b-phone" className="adm-label">Customer's mobile</label>
          <input id="b-phone" required type="tel" dir="ltr" maxLength={30} className="adm-input num coarse:h-11" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
        </div>
        <div>
          <label htmlFor="b-size" className="adm-label">Packed parcel</label>
          <select id="b-size" required className="adm-input coarse:h-11" value={form.size} onChange={(e) => set({ size: e.target.value as BookingForm["size"] })}>
            <option value="">Choose the size</option>
            {PARCEL_SIZES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-2">Changes here go to Bosta only. The order keeps what the customer typed. Book anything bigger in Bosta's dashboard.</p>
        <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" required className="h-4 w-4 shrink-0" checked={form.paidInFull} onChange={(e) => set({ paidInFull: e.target.checked })} />
          The customer has paid in full, delivery included. Bosta won't collect any money.
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" className="adm-btn-primary coarse:h-11">{busy ? "Booking…" : "Book with Bosta"}</button>
          <button type="button" className="adm-btn coarse:h-11" onClick={() => setOpen(false)}>Not now</button>
        </div>
      </fieldset>
    </form>
  );
}
