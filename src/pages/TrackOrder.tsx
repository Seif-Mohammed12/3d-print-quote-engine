import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Check } from "lucide-react";
import Layout from "@/components/Layout";
import { TRACK_STAGES, bostaTrackingUrl, nextStep, stageLabel, trackOrder, type TrackedOrder } from "@/lib/order-tracking";
import { whatsappLink } from "../../shared/assistant.js";
import { courierName, deliveryCostNote, totalLabel } from "../../shared/delivery.js";

const fieldClass =
  "w-full min-h-12 border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none";

const day = (value?: string) =>
  value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

function Stages({ order }: { order: TrackedOrder }) {
  const current = TRACK_STAGES.indexOf(order.status);
  return (
    <ol className="ruled border-y border-border">
      {TRACK_STAGES.map((stage, i) => {
        const done = i < current || order.status === "completed";
        const now = i === current && !done;
        return (
          <li key={stage} aria-current={i === current ? "step" : undefined} className="flex min-h-12 items-center gap-3 py-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
              {done ? <Check className="h-4 w-4" /> : <span className={now ? "h-2.5 w-2.5 bg-ink" : "h-2.5 w-2.5 border border-input"} />}
            </span>
            <span className={now ? "font-semibold" : done ? "" : "text-muted-foreground"}>
              {stageLabel(stage, order)}
              {done ? <span className="sr-only">, done</span> : null}
            </span>
            {i <= current && order.reached[stage] ? (
              <span className="ml-auto text-sm text-muted-foreground">{day(order.reached[stage])}</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Result({ order }: { order: TrackedOrder }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [order]);
  return (
    <section aria-labelledby="tracked-order" className="space-y-8">
      <div>
        <h2 id="tracked-order" ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-[-0.03em] focus:outline-none">
          {stageLabel(order.status, order)}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {order.code} · placed {day(order.placedAt)}
        </p>
      </div>

      <div className="border border-border p-5">
        <h3 className="font-semibold">Next step</h3>
        <p className="mt-1">{nextStep(order)}</p>
        <a href={whatsappLink(`Hi, I'm asking about order ${order.code}.`)} className="btn-secondary mt-4" rel="noopener">
          WhatsApp us
        </a>
      </div>

      {order.parcel ? (
        <p>
          Bosta tracking number <strong className="select-all">{order.parcel.trackingNumber}</strong>
          <a href={bostaTrackingUrl(order.parcel.trackingNumber)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-fit items-center font-semibold underline underline-offset-2">
            See it on Bosta's website
          </a>
        </p>
      ) : null}

      {order.status === "cancelled" ? null : <Stages order={order} />}

      <dl className="ruled border-y border-border text-[15px]">
        {order.items.map((item, i) => (
          <div key={i} className="flex justify-between gap-4 py-3">
            <dt className="min-w-0 break-words">
              {item.name}
              {item.primaryColor ? (
                <span className="block text-sm text-muted-foreground">
                  {[item.primaryColor, item.secondaryColor].filter(Boolean).join(" / ")}
                </span>
              ) : null}
            </dt>
            <dd className="shrink-0">× {item.qty}</dd>
          </div>
        ))}
        {order.delivery ? (
          <div className="flex justify-between gap-4 py-3">
            <dt>{order.delivery === "pickup" ? "Pickup" : `${courierName(order.delivery)} delivery`}</dt>
            <dd>{deliveryCostNote(order.delivery, order.shipping) || `${order.shipping} EGP`}</dd>
          </div>
        ) : null}
        {order.total != null ? (
          <div className="flex justify-between gap-4 py-3 font-semibold">
            <dt>{totalLabel(order.delivery, order.shipping)}</dt>
            <dd>{order.total} EGP</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

export default function TrackOrder() {
  // Filled in when the customer comes from their order's confirmation page.
  const from = useLocation().state as { orderCode?: string; email?: string } | null;
  const [orderCode, setOrderCode] = useState(from?.orderCode || "");
  const [email, setEmail] = useState(from?.email || "");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Track your order · 3D Print It";
    return () => {
      document.title = "3D Print It";
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      setOrder(await trackOrder(orderCode, email));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <section className="frame pt-8 md:pt-14">
        <h1 className="text-[40px] font-bold leading-none tracking-[-0.035em] md:text-[72px]">Track your order</h1>
        <p className="mt-3 max-w-lg text-muted-foreground md:text-lg">
          No account needed. Your order number is in your order email.
        </p>
      </section>

      <div className="frame mb-20 mt-10 grid gap-12 md:mb-28 md:mt-14 md:grid-cols-12 md:gap-10">
        <form onSubmit={submit} className="space-y-5 md:col-span-5">
          <div>
            <label htmlFor="track-code" className="mb-1.5 block text-[15px] font-semibold">Order number</label>
            <input
              id="track-code"
              required
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              className={fieldClass}
              placeholder="PO-20261229-AB3D"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={60}
            />
          </div>
          <div>
            <label htmlFor="track-email" className="mb-1.5 block text-[15px] font-semibold">Email used for the order</label>
            <input
              id="track-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
              placeholder="you@example.com"
              maxLength={254}
            />
          </div>
          {error ? (
            <p role="alert" className="border-l-2 border-destructive pl-3 text-[15px]">
              {error}{" "}
              <a href={whatsappLink()} className="font-semibold underline underline-offset-2" rel="noopener">
                WhatsApp us
              </a>
            </p>
          ) : null}
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={loading} aria-busy={loading}>
            {loading ? "Looking…" : "Track order"}
          </button>
        </form>
        <div className="md:col-span-6 md:col-start-7">{order ? <Result order={order} /> : null}</div>
      </div>
    </Layout>
  );
}
