import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackOrder } from "../../api/orders-track.js";
import { LOOKUPS_PER_EMAIL, normalizeOrderCode, publicOrder } from "../../api/_lib/order-tracking.js";
import { buildCustomerOrderHtml } from "../../api/_lib/order-email.js";
import { bostaTrackingUrl, nextStep, stageLabel, type TrackedOrder } from "@/lib/order-tracking";
import TrackOrder from "@/pages/TrackOrder";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const ROW = {
  id: "row-id",
  order_code: "PO-20261229-AB3D",
  order_type: "product",
  status: "processing",
  created_at: "2026-12-29T10:00:00Z",
  customer_name: "SECRET NAME",
  customer_email: "Guest@Example.com",
  customer_phone: "SECRET PHONE",
  customer_notes: "SECRET NOTES",
  admin_notes: "SECRET ADMIN",
  shipping: { method: "aramex", address: { line1: "SECRET STREET" } },
  payment: { method: "wallet", deposit: { percent: 50, amount: 275, balance: 275 } },
  totals: { subtotal: 550, shipping: 0, total: 550 },
};
const ITEMS = [
  { name: "Nami Stand", qty: 1, item_data: { primaryColor: "Matte Red", options: [{ group: "Name", value: "SECRET TEXT" }], note: "SECRET ITEM NOTE" } },
];
const HISTORY = [
  { new_status: "pending", created_at: "2026-12-29T10:00:00Z", note: "SECRET HISTORY" },
  { new_status: "processing", created_at: "2026-12-30T10:00:00Z" },
];

/** A stand-in database that also records what was asked of it. */
function fakeDb({ allowed = true as unknown, limitError = null as unknown } = {}) {
  const calls: string[] = [];
  const hashes: Record<string, unknown>[] = [];
  const query = (table: string) => {
    let code = "";
    const result = () => ({ data: table === "order_items" ? ITEMS : HISTORY, error: null });
    const q = {
      select: () => q,
      eq: (_c: string, v: string) => ((code = v), q),
      order: () => Promise.resolve(result()),
      maybeSingle: () => Promise.resolve({ data: code === ROW.order_code ? ROW : null, error: null }),
    };
    calls.push(table);
    return q;
  };
  return {
    calls,
    hashes,
    from: query,
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      hashes.push(args);
      return Promise.resolve({ data: allowed, error: limitError });
    },
  };
}
const ask = async (body: unknown, db = fakeDb(), secret: string | undefined = "secret") => {
  const res = await trackOrder(
    { httpMethod: "POST", headers: { "x-nf-client-connection-ip": "203.0.113.9" }, body: JSON.stringify(body) },
    { db, secret }
  );
  return { status: res.statusCode, text: res.body, body: JSON.parse(res.body) };
};
const good = { orderCode: "PO-20261229-AB3D", email: "guest@example.com" };

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("looking up an order", () => {
  it("shows status, items and total, and nothing private", async () => {
    const res = await ask({ orderCode: " #po-20261229-ab3d ", email: "GUEST@example.com " });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ code: "PO-20261229-AB3D", status: "processing", total: 550, delivery: "aramex" });
    expect(res.body.order.items).toEqual([{ name: "Nami Stand", qty: 1, primaryColor: "Matte Red", secondaryColor: null }]);
    expect(res.text).not.toMatch(/SECRET|guest@|row-id/i);
  });

  it("gives the same answer for an unknown order and a wrong email", async () => {
    const unknownDb = fakeDb();
    const wrongDb = fakeDb();
    const unknown = await ask({ ...good, orderCode: "PO-20261229-ZZZZ" }, unknownDb);
    const wrong = await ask({ ...good, email: "other@example.com" }, wrongDb);
    expect(unknown.status).toBe(404);
    expect(wrong).toEqual(unknown);
    expect(wrongDb.calls).toEqual(unknownDb.calls);
  });

  it("counts every lookup by visitor and by email, as hashes only", async () => {
    const db = fakeDb();
    await ask(good, db);
    expect(db.calls[0]).toBe("order_lookup_hit");
    expect(db.hashes[0].p_visitor_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(db.hashes[0].p_email_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(db.hashes[0].p_visitor_hash).not.toBe(db.hashes[0].p_email_hash);
    expect(db.hashes[0].p_email_limit).toBe(LOOKUPS_PER_EMAIL);
  });

  it("never reads an order when the limit is reached or can't be checked", async () => {
    const full = fakeDb({ allowed: false });
    expect((await ask(good, full)).status).toBe(429);
    const missing = fakeDb({ allowed: null, limitError: { code: "PGRST202" } });
    expect((await ask(good, missing)).status).toBe(503);
    expect([...full.calls, ...missing.calls]).toEqual(["order_lookup_hit", "order_lookup_hit"]);
    expect((await ask(good, fakeDb(), "")).status).toBe(503);
  });

  it("refuses bad input before touching the database", async () => {
    const db = fakeDb();
    for (const bad of [{}, { ...good, email: "x" }, { ...good, orderCode: "%" }, { ...good, orderCode: { a: 1 } }]) {
      expect((await ask(bad, db)).status).toBe(400);
    }
    expect(db.calls).toEqual([]);
  });

  it("reads the number however it was typed", () => {
    expect(normalizeOrderCode("po–20261229–ab3d")).toBe("PO-20261229-AB3D");
    expect(normalizeOrderCode("PO-20261229-AB3D,status.eq.x")).toBeNull();
  });

  it("never shows a quote's own estimate as a price", () => {
    expect(publicOrder({ ...ROW, order_type: "quote" }, [], [])).toMatchObject({ total: null, deposit: null });
  });
});

describe("the next step", () => {
  const order: TrackedOrder = publicOrder(ROW, ITEMS, HISTORY);
  it("matches the status, the delivery and the deposit", () => {
    expect(nextStep({ ...order, status: "pending" })).toContain("Pay the 275 EGP deposit (NON-REFUNDABLE) by mobile wallet");
    expect(nextStep({ ...order, status: "pending", deposit: null })).toContain("We're checking your order");
    expect(nextStep(order)).toContain("275 EGP, plus delivery, is due before we ship");
    expect(nextStep({ ...order, status: "shipped" })).toBe("Your order has left the studio.");
    expect(nextStep({ ...order, status: "shipped", delivery: "pickup" })).toContain("due at pickup");
    expect(stageLabel("shipped", { delivery: "pickup" })).toBe("Ready for pickup");
  });
});

describe("a parcel with Bosta", () => {
  const row = (over = {}) => ({ tracking_number: "5108002", bosta_state: 41, problem_reason: null, ...over });
  const see = (status: string, shipment: unknown): TrackedOrder => publicOrder({ ...ROW, status, shipping: { method: "bosta" } }, ITEMS, HISTORY, shipment);

  it("tells the customer where it is", () => {
    expect(nextStep(see("shipped", row()))).toContain("out for delivery");
    expect(nextStep(see("shipped", row({ bosta_state: 24 })))).toContain("on its way");
    expect(nextStep(see("shipped", row({ bosta_state: 47, problem_reason: "SECRET REASON" })))).toContain("couldn't deliver your parcel yet");
    expect(nextStep(see("shipped", row({ bosta_state: 100, problem_reason: "Lost" })))).toContain("There's a problem with your parcel");
    expect(nextStep(see("shipped", row({ problem_reason: "It's on its way back to you." })))).toContain("There's a problem with your parcel");
    expect(nextStep(see("shipped", row({ bosta_state: null })))).toBe("Your order has left the studio.");
    expect(nextStep(see("processing", row({ bosta_state: 10 })))).toContain("We're printing");
  });

  it("keeps Bosta's reason private, and says nothing about a cancelled order's parcel", () => {
    expect(JSON.stringify(see("shipped", row({ bosta_state: 47, problem_reason: "SECRET REASON" })))).not.toContain("SECRET");
    expect(see("cancelled", row()).parcel).toBeNull();
    expect(see("shipped", null).parcel).toBeNull();
  });

  it("links to Bosta's own page", () => {
    expect(bostaTrackingUrl("51/08")).toBe("https://bosta.co/en-eg/tracking-shipments?shipment-number=51%2F08");
  });
});

describe("the tracking page", () => {
  const open = (state?: unknown) => render(<MemoryRouter initialEntries={[{ pathname: "/track-order", state }]}><TrackOrder /></MemoryRouter>);
  const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("arrives filled in from the confirmation page and shows the order", async () => {
    const fetchMock = reply(200, { order: publicOrder(ROW, ITEMS, HISTORY) });
    vi.stubGlobal("fetch", fetchMock);
    open(good);
    fireEvent.click(screen.getByRole("button", { name: "Track order" }));
    expect(await screen.findByRole("heading", { name: "Printing" })).toHaveFocus();
    expect(screen.getByText("Total before delivery")).toBeInTheDocument();
    expect(screen.getByText("Not included yet")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/orders-track");
  });

  it("says why it found nothing and offers WhatsApp", async () => {
    vi.stubGlobal("fetch", reply(404, { error: "We couldn't find an order with that number and email." }));
    open(good);
    fireEvent.click(screen.getByRole("button", { name: "Track order" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't find an order");
    expect(screen.getByRole("link", { name: "WhatsApp us" })).toBeInTheDocument();
  });
});

it("tells customers about the page in their order email", () => {
  const html = buildCustomerOrderHtml({ orderCode: "PO-1", customer: {}, items: [], shipping: ROW.shipping, payment: ROW.payment, totals: ROW.totals, payTo: null } as never);
  expect(html).toContain("https://3dprintit-eg.com/track-order");
});
