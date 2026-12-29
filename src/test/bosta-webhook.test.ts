import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bostaWebhook } from "../../api/bosta-webhook.js";
import { orderShipment } from "../../api/admin-order-shipment.js";

const SECRET = "a-long-test-secret-for-bosta-123";
type Row = Record<string, unknown>;

/** A stand-in database with one order and its booking. `failOnce` makes the order's update fail once. */
function fakeDb(status = "processing", shipment: Row = {}, { failOnce = false } = {}) {
  const order: Row = { id: "o1", status };
  const row: Row = { order_id: "o1", state: "booked", reference: "PO-1", tracking_number: "5108002", bosta_state: null, bosta_state_at: null, problem_reason: null, ...shipment };
  let fail = failOnce;
  const from = (table: string) => {
    const target = table === "orders" ? order : row;
    const tests: Array<(r: Row) => boolean> = [];
    let patch: Row = {};
    const run = () => {
      if (table === "orders" && fail) {
        fail = false;
        return { data: null, error: { message: "down" } };
      }
      if (!tests.every((t) => t(target))) return { data: null, error: null };
      Object.assign(target, patch);
      return { data: { ...target }, error: null };
    };
    const q = {
      update: (v: Row) => ((patch = v), q),
      select: () => q,
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      or: (text: string) => {
        const at = text.split("lte.")[1];
        tests.push((r) => r.bosta_state_at == null || Date.parse(String(r.bosta_state_at)) <= Date.parse(at));
        return q;
      },
      maybeSingle: async () => run(),
      then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
    };
    return q;
  };
  return { from, order, row };
}

const T = Date.now() - 3_600_000;
const update = (state: number, over: Row = {}) => ({ _id: "x", trackingNumber: 5108002, state, type: "SEND", timeStamp: T, numberOfAttempts: 0, businessReference: "PO-1", ...over });

async function send(db: ReturnType<typeof fakeDb>, body: unknown, { header = SECRET, secret = SECRET, method = "POST" } = {}) {
  const res = await bostaWebhook({ httpMethod: method, headers: { authorization: header }, body: JSON.stringify(body) } as never, { db, secret } as never);
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

describe("who may send updates", () => {
  it("changes nothing without the right secret", async () => {
    const db = fakeDb();
    for (const header of ["", "wrong", SECRET + "x", SECRET.slice(1)]) expect((await send(db, update(45), { header })).status).toBe(401);
    expect((await send(db, update(45), { method: "GET" })).status).toBe(405);
    expect(db.order.status).toBe("processing");
  });

  it("stays closed when the secret is missing or short", async () => {
    const db = fakeDb();
    expect((await send(db, update(45), { header: "", secret: "" })).status).toBe(503);
    expect((await send(db, update(45), { header: "short", secret: "short" })).status).toBe(503);
    expect(db.order.status).toBe("processing");
  });

  it("refuses something that isn't an update", async () => {
    for (const bad of [{}, update(45, { trackingNumber: null }), update(45, { trackingNumber: "a,b" }), { trackingNumber: 5108002 }, update(45, { state: "x" })]) {
      expect((await send(fakeDb(), bad)).status).toBe(400);
    }
  });
});

describe("what an update does to the order", () => {
  it.each([
    ["picked up", 21, "processing", "shipped"],
    ["picked up", 21, "confirmed", "shipped"],
    ["at the warehouse, when the pickup message was missed", 24, "processing", "shipped"],
    ["out for delivery", 41, "processing", "shipped"],
    ["delivered", 45, "shipped", "completed"],
    ["a courier only assigned", 20, "processing", "processing"],
    ["a failed try", 47, "shipped", "shipped"],
    ["lost", 100, "shipped", "shipped"],
    ["picked up, on a finished order", 21, "completed", "completed"],
    ["picked up, on a cancelled order", 21, "cancelled", "cancelled"],
    ["delivered, on a cancelled order", 45, "cancelled", "cancelled"],
    ["delivered, on a pending order", 45, "pending", "pending"],
  ])("%s (%i): %s becomes %s", async (_name, state, before, after) => {
    const db = fakeDb(before);
    expect((await send(db, update(state))).body.result).toBe("saved");
    expect(db.order.status).toBe(after);
    expect(db.row.bosta_state).toBe(state);
  });

  it("reads the same state the other way round when a parcel is coming back", async () => {
    const db = fakeDb("shipped");
    await send(db, update(41, { type: "RTO" }));
    expect(db.order.status).toBe("shipped");
    expect(db.row.problem_reason).toBe("It's on its way back to you.");
    await send(db, update(46, { type: "RTO", timeStamp: T + 1 }));
    expect(db.row.problem_reason).toBe("It came back to you.");
    const early = fakeDb("processing");
    await send(early, update(24, { type: "RTO" }));
    expect(early.order.status).toBe("processing");
  });

  it("keeps a failed try's reason until the parcel goes out again", async () => {
    const db = fakeDb("shipped");
    await send(db, update(47, { exceptionReason: "Customer is not answering.", exceptionCode: 7, numberOfAttempts: 1 }));
    expect(db.row).toMatchObject({ problem_reason: "Customer is not answering.", problem_code: 7, attempts_made: 1 });
    await send(db, update(24, { timeStamp: T + 1000 }));
    expect(db.row.problem_reason).toBe("Customer is not answering.");
    await send(db, update(41, { timeStamp: T + 2000 }));
    expect(db.row.problem_reason).toBeNull();
  });

  it("ignores an update that arrives late", async () => {
    const db = fakeDb("shipped");
    await send(db, update(45, { timeStamp: T + 5000 }));
    expect((await send(db, update(47))).body.result).toBe("ignored");
    expect(db.row).toMatchObject({ bosta_state: 45, problem_reason: null });
  });

  it("isn't blocked later by a time in the future", async () => {
    const db = fakeDb();
    await send(db, update(21, { timeStamp: Date.now() + 1e10 }));
    expect(Date.parse(String(db.row.bosta_state_at))).toBeLessThanOrEqual(Date.now());
  });

  it("finishes the job when Bosta sends it again after an error", async () => {
    const db = fakeDb("shipped", {}, { failOnce: true });
    expect((await send(db, update(45))).status).toBe(500);
    expect(db.order.status).toBe("shipped");
    expect((await send(db, update(45))).status).toBe(200);
    expect(db.order.status).toBe("completed");
  });

  it("ignores parcels it doesn't know, and bookings that were removed", async () => {
    expect((await send(fakeDb(), update(45, { trackingNumber: 999999, businessReference: null }))).body.result).toBe("ignored");
    const cleared = fakeDb("processing", { state: "cleared", tracking_number: null });
    expect((await send(cleared, update(45))).body.result).toBe("ignored");
    expect(cleared.order.status).toBe("processing");
  });

  it("settles a booking whose answer never came", async () => {
    const db = fakeDb("processing", { state: "unsure", tracking_number: null });
    expect((await send(db, update(21))).body.result).toBe("saved");
    expect(db.row).toMatchObject({ state: "booked", tracking_number: "5108002" });
    expect(db.order.status).toBe("shipped");
  });
});

it("lists open orders with a parcel problem for the Today page", async () => {
  const asked: unknown[][] = [];
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "not", "in", "order"]) q[k] = (...a: unknown[]) => (asked.push([k, ...a]), q);
  q.limit = async () => ({ data: [{ order_id: "o1", problem_reason: "Lost", bosta_state: 100, bosta_state_at: null }], error: null });
  const res = await orderShipment({ httpMethod: "GET", queryStringParameters: { problems: "1" } } as never, { db: { from: () => q }, key: "" } as never);
  expect(JSON.parse(res.body).problems).toEqual([{ orderId: "o1", problem: "Lost", progress: "Lost", at: null }]);
  expect(asked).toContainEqual(["in", "orders.status", ["confirmed", "processing", "shipped"]]);
});
