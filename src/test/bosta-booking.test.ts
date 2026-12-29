import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { orderShipment } from "../../api/admin-order-shipment.js";
import { createDelivery, fetchLabel, findDelivery } from "../../api/_lib/bosta-api.js";
import { deliveryRequest, egyptianMobile, publicShipment } from "../../api/_lib/shipments.js";

const ID = "11111111-1111-4111-8111-111111111111";
const DISTRICT = { id: "d1", name: "First Settlement", ar: "التجمع الاول", area: "New Cairo" };
const ORDER = {
  id: ID,
  order_code: "PO-20261229-AB3D",
  order_type: "product",
  status: "confirmed",
  customer_name: "Mona Ali Hassan",
  shipping: { method: "bosta", address: { line1: "12 Test Street", city: "New Cairo", governorate: "Cairo" } },
  totals: { subtotal: 1100, shipping: 120, total: 1220 },
  order_items: [{ name: "Nami Stand", qty: 2 }],
};
const BOOK = { orderId: ID, action: "book", paidInFull: true, size: "MEDIUM", phone: "+20 101 234 5678", line1: "12 Test Street", line2: "", districtId: "d1" };

type Row = Record<string, unknown>;

/** A stand-in database: one order, and an order_shipments table with its one-row-per-order rule. */
function fakeDb(order: Row | null = ORDER, { missing = false } = {}) {
  const state = { row: null as Row | null };
  const from = (table: string) => {
    let op = "select";
    let values: Row = {};
    const filters: Array<[string, unknown]> = [];
    const q = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      maybeSingle: async () => {
        if (table === "orders") return { data: order, error: null };
        if (missing) return { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
        if (op === "insert") {
          if (state.row) return { data: null, error: { code: "23505", message: "duplicate key" } };
          state.row = { updated_at: new Date().toISOString(), ...values };
          return { data: { ...state.row }, error: null };
        }
        if (!state.row || !filters.every(([k, v]) => state.row![k] === v)) return { data: null, error: null };
        if (op === "update") state.row = { ...state.row, ...values };
        return { data: { ...state.row }, error: null };
      },
    };
    return q;
  };
  return { from, state };
}

const booked = { outcome: "booked", tracking: "5108002", id: "bid" };
const fakeApi = (over: Row = {}) => ({
  bostaDistricts: vi.fn(async () => [DISTRICT]),
  createDelivery: vi.fn(async () => booked as Row),
  findDelivery: vi.fn(async () => ({ outcome: "none" }) as Row),
  fetchLabel: vi.fn(async () => ({ pdf: "JVBERi0=" }) as Row),
  ...over,
});

async function post(db: ReturnType<typeof fakeDb>, api: ReturnType<typeof fakeApi>, body: Row, key = "test-key") {
  const res = await orderShipment({ httpMethod: "POST", headers: {}, body: JSON.stringify(body) } as never, { db, key, userId: null, api } as never);
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("booking an order with Bosta", () => {
  it("books once and saves the tracking number", async () => {
    const db = fakeDb();
    const api = fakeApi();
    const res = await post(db, api, BOOK);
    expect(res.status).toBe(200);
    expect(res.body.shipment).toMatchObject({ state: "booked", trackingNumber: "5108002" });
    const again = await post(db, api, BOOK);
    expect(again.status).toBe(409);
    expect(again.body.shipment.trackingNumber).toBe("5108002");
    expect(api.createDelivery).toHaveBeenCalledTimes(1);
  });

  it("books once when the button is pressed twice at the same moment", async () => {
    const db = fakeDb();
    const api = fakeApi();
    const res = await Promise.all([post(db, api, BOOK), post(db, api, BOOK), post(db, api, BOOK)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(api.createDelivery).toHaveBeenCalledTimes(1);
  });

  it("tells Bosta to collect nothing, and leaves out the email", () => {
    const req = deliveryRequest({ order: ORDER, reference: "R", size: "SMALL", district: DISTRICT, city: "Cairo", phone: "01012345678", line1: "12 Test Street", line2: "" });
    expect(req).toMatchObject({
      type: 10,
      cod: 0,
      escrowInfo: { isExcluded: true },
      goodsInfo: { amount: 1100 },
      businessReference: "R",
      dropOffAddress: { city: "Cairo", districtId: "d1", firstLine: "12 Test Street" },
      receiver: { firstName: "Mona", lastName: "Ali Hassan", phone: "01012345678" },
      specs: { size: "SMALL", packageDetails: { itemsCount: 2, description: "2 x Nami Stand" } },
    });
    expect(JSON.stringify(req)).not.toMatch(/email/i);
  });

  it.each([
    ["not paid in full", { paidInFull: false }, {}],
    ["a tick sent as text", { paidInFull: "true" }, {}],
    ["no size", { size: "HUGE" }, {}],
    ["a landline", { phone: "0223456789" }, {}],
    ["a short address", { line1: "12 a" }, {}],
    ["a district from somewhere else", { districtId: "other" }, {}],
    ["a pending order", {}, { status: "pending" }],
    ["a cancelled order", {}, { status: "cancelled" }],
    ["a pickup order", {}, { shipping: { method: "pickup" } }],
    ["a quote", {}, { order_type: "quote" }],
  ])("never asks Bosta for %s", async (_name, body, order) => {
    const db = fakeDb({ ...ORDER, ...order });
    const api = fakeApi();
    const res = await post(db, api, { ...BOOK, ...body });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.error).toBeTruthy();
    expect(api.createDelivery).not.toHaveBeenCalled();
    expect(db.state.row).toBeNull();
  });

  it("asks for the key and the database change, and books nothing without them", async () => {
    const api = fakeApi();
    expect((await post(fakeDb(), api, BOOK, "")).body.code).toBe("NO_KEY");
    const res = await post(fakeDb(ORDER, { missing: true }), api, BOOK);
    expect(res.body).toMatchObject({ code: "SETUP_REQUIRED", migration: "supabase/migrations/20270101_order_shipments.sql" });
    expect(api.createDelivery).not.toHaveBeenCalled();
  });

  it("shows Bosta's reason and allows another try after a refusal, with the same reference", async () => {
    const db = fakeDb();
    const api = fakeApi({ createDelivery: vi.fn().mockResolvedValueOnce({ outcome: "refused", message: "COD must be positive" }).mockResolvedValue(booked) });
    expect((await post(db, api, BOOK)).body.shipment).toMatchObject({ state: "failed", error: "COD must be positive" });
    expect((await post(db, api, BOOK)).body.shipment.state).toBe("booked");
    expect(vi.mocked(api.createDelivery).mock.calls.map((c) => (c as unknown[])[1])).toMatchObject([
      { uniqueBusinessReference: ORDER.order_code },
      { uniqueBusinessReference: ORDER.order_code },
    ]);
  });
});

describe("when Bosta doesn't answer", () => {
  const silent = { createDelivery: vi.fn(async () => ({ outcome: "unsure" }) as Row) };

  it("refuses to book again until it has been checked", async () => {
    const db = fakeDb();
    const api = fakeApi(silent);
    expect((await post(db, api, BOOK)).body.shipment.state).toBe("unsure");
    expect((await post(db, api, BOOK)).status).toBe(409);
  });

  it("finds a booking that did go through", async () => {
    const db = fakeDb();
    const api = fakeApi({ ...silent, findDelivery: vi.fn(async () => booked as Row) });
    await post(db, api, BOOK);
    expect((await post(db, api, { orderId: ID, action: "check" })).body.shipment).toMatchObject({ state: "booked", trackingNumber: "5108002" });
  });

  it("stays unsure when Bosta can't tell us", async () => {
    const db = fakeDb();
    const api = fakeApi({ ...silent, findDelivery: vi.fn(async () => ({ outcome: "unsure" }) as Row) });
    await post(db, api, BOOK);
    expect((await post(db, api, { orderId: ID, action: "check" })).status).toBe(502);
    expect(db.state.row!.state).toBe("unsure");
  });

  it("calls a booking that was cut off unsure after a minute, not before", () => {
    const at = Date.parse("2026-12-29T10:00:00Z");
    const row = { state: "booking", updated_at: "2026-12-29T10:00:00Z" };
    expect(publicShipment(row, at + 30_000)!.state).toBe("booking");
    expect(publicShipment(row, at + 61_000)!.state).toBe("unsure");
  });
});

describe("booking again after cancelling in Bosta", () => {
  it("needs the tick and the current tracking number, then uses a new reference", async () => {
    const db = fakeDb();
    const api = fakeApi();
    await post(db, api, BOOK);
    const clear = { orderId: ID, action: "clear", trackingNumber: "5108002", cancelledInBosta: true };
    expect((await post(db, api, { ...clear, cancelledInBosta: false })).status).toBe(400);
    expect((await post(db, api, { ...clear, trackingNumber: "999" })).status).toBe(409);
    expect(db.state.row!.state).toBe("booked");
    expect((await post(db, api, clear)).body.shipment).toBeNull();
    await post(db, api, BOOK);
    expect((vi.mocked(api.createDelivery).mock.calls[1] as unknown[])[1]).toMatchObject({ uniqueBusinessReference: `${ORDER.order_code}-2` });
  });

  it("only gives a label for a booked order", async () => {
    const db = fakeDb();
    const api = fakeApi();
    expect((await post(db, api, { orderId: ID, action: "label" })).status).toBe(409);
    await post(db, api, BOOK);
    expect((await post(db, api, { orderId: ID, action: "label", paper: "A6" })).body.pdf).toBe("JVBERi0=");
    expect(api.fetchLabel).toHaveBeenCalledWith("test-key", "5108002", "A6");
  });
});

describe("reading Bosta's answers", () => {
  // Node has this; the simulated browser the tests run in doesn't.
  beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => undefined }));

  const answer = (status: number, body: unknown) => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("sends the key only to Bosta, over https", async () => {
    const f = answer(200, { success: true, data: { trackingNumber: 5108002, _id: "x" } });
    expect(await createDelivery("k", {})).toEqual({ outcome: "booked", tracking: "5108002", id: "x" });
    expect(f.mock.calls[0][0]).toBe("https://app.bosta.co/api/v2/deliveries?apiVersion=1");
    expect(f.mock.calls[0][1]).toMatchObject({ redirect: "error", headers: { Authorization: "k" } });
  });

  it.each([
    ["a clear no", 400, { success: false, message: "City Not Found" }, "refused"],
    ["a no sent as a success", 200, { success: false, message: "No" }, "refused"],
    ["a wrong key", 401, { success: false }, "refused"],
    ["a server error", 500, { success: false }, "unsure"],
    ["a gateway page", 502, "<html>", "unsure"],
    ["a clash", 409, { success: false }, "unsure"],
    ["a success with no tracking number", 200, { success: true, data: {} }, "unsure"],
  ])("treats %s correctly", async (_name, status, body, outcome) => {
    answer(status, body);
    expect((await createDelivery("k", {})).outcome).toBe(outcome);
  });

  it("is unsure when the connection drops", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("failed"); }));
    expect(await createDelivery("k", {})).toEqual({ outcome: "unsure" });
  });

  it("only believes a search that matches our reference", async () => {
    const mine = { trackingNumber: "5108002", businessReference: "PO-1", _id: "x" };
    const other = { trackingNumber: "777777", businessReference: "PO-9" };
    answer(200, { success: true, data: { deliveries: [other, mine] } });
    expect(await findDelivery("k", "PO-1")).toEqual({ outcome: "booked", tracking: "5108002", id: "x" });
    answer(200, { success: true, data: { deliveries: [] } });
    expect((await findDelivery("k", "PO-1")).outcome).toBe("none");
    for (const data of [{ deliveries: [other] }, { deliveries: [mine, { ...mine, trackingNumber: "5108003" }] }, {}, null]) {
      answer(200, { success: true, data });
      expect((await findDelivery("k", "PO-1")).outcome).toBe("unsure");
    }
  });

  it("accepts a label as a file or as text, and nothing else", async () => {
    const base64 = Buffer.from("%PDF-1.4 test").toString("base64");
    for (const body of ["%PDF-1.4 test", base64, { success: true, data: base64 }]) {
      answer(200, body);
      expect(await fetchLabel("k", "1", "A4")).toEqual({ pdf: base64 });
    }
    answer(200, { success: true, message: "AirwayBill will be exported to your email!" });
    expect((await fetchLabel("k", "1", "A4")).error).toMatch(/dashboard/);
  });

  it("reads Egyptian mobiles however they are typed", () => {
    for (const p of ["01012345678", "+201012345678", "0020 101 234 5678", "2001012345678", "1012345678", "٠١٠١٢٣٤٥٦٧٨"]) expect(egyptianMobile(p)).toBe("01012345678");
    for (const p of ["", null, "0223456789", "01312345678", "010123456789", "+447700900123"]) expect(egyptianMobile(p)).toBeNull();
  });
});
