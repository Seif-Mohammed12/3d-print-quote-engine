import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { depositFor } from "../../shared/order-deposit.js";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const ORDER = "22222222-2222-4222-8222-222222222222";
type SentBody = { to?: unknown; html?: string; order_code?: string; status?: string; payment?: unknown } | null;
type Call = { method: string; url: URL; body: SentBody };

/** Answers like Supabase and the email service do, and keeps what was sent. */
function stubServices({ orderStatus = "pending" } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, url, body });
    const table = url.pathname.split("/").pop();
    let reply: unknown = [];
    if (table === "products") reply = [{ id: PRODUCT, slug: "cup", name: "Cup", brand: "pforge", base_price: 275, is_published: true, in_stock: true, stock_qty: 5 }];
    if (table === "user") reply = { id: "u1", email: "a@b.co", aud: "authenticated" };
    if (table === "orders" && method === "POST") reply = { id: ORDER, order_code: body?.order_code, status: "pending", created_at: "2026-12-29T00:00:00Z" };
    if (table === "orders" && method === "GET") reply = [{ id: ORDER, user_id: "u1", status: orderStatus, metadata: {} }];
    if (table === "orders" && method === "PATCH") reply = [{ id: ORDER, order_code: "PO-1", status: "cancelled" }];
    if (url.hostname === "api.resend.com") reply = { id: "mail" };
    return new Response(JSON.stringify(reply), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

async function placeOrder(extra = {}) {
  const { handler } = await import("../../api/orders-create.js");
  const res = await handler({
    httpMethod: "POST",
    headers: {},
    body: JSON.stringify({
      orderType: "product",
      guestToken: "a".repeat(32),
      customer: { name: "Test", email: "test@example.com", phone: "1" },
      shipping: { method: "pickup" },
      payment: { method: "instapay" },
      items: [{ productId: PRODUCT, qty: 1 }],
      totals: { total: 275 },
      ...extra,
    }),
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", "https://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("RESEND_FROM_EMAIL", "shop@example.com");
  vi.stubEnv("INSTAPAY_ADDRESS", "studio@instapay");
  vi.stubEnv("TELDA_USERNAME", "@studio");
  vi.stubEnv("WALLET_NUMBER", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("depositFor", () => {
  it("is half the total in whole pounds, and the two parts add up", () => {
    expect(depositFor(500)).toEqual({ percent: 50, amount: 250, balance: 250 });
    expect(depositFor(275)).toEqual({ percent: 50, amount: 138, balance: 137 });
    expect(depositFor(99.5)).toEqual({ percent: 50, amount: 50, balance: 49.5 });
    expect(depositFor(0).amount).toBe(0);
    expect(depositFor(undefined).amount).toBe(0);
  });
});

describe("placing an order", () => {
  it("records the server's own deposit, whatever the browser claims", async () => {
    const calls = stubServices();
    const res = await placeOrder({ payment: { method: "telda", deposit: { percent: 1, amount: 1, balance: 0 } } });
    expect(res.status).toBe(200);
    const saved = calls.find((c) => c.method === "POST" && c.url.pathname.endsWith("/orders"))?.body;
    expect(saved?.status).toBe("pending");
    expect(saved?.payment).toEqual({ method: "telda", deposit: { percent: 50, amount: 138, balance: 137 } });
    expect(res.body.deposit.amount).toBe(138);
    expect(res.body.payTo).toBe("@studio");
  });

  it("emails the customer how to pay, and that the deposit is NON-REFUNDABLE", async () => {
    const calls = stubServices();
    const res = await placeOrder();
    const mail = calls.filter((c) => c.url.hostname === "api.resend.com").map((c) => c.body);
    const customer = mail.find((m) => String(m?.to).includes("test@example.com"));
    expect(customer?.html).toContain("NON-REFUNDABLE");
    expect(customer?.html).toContain("Send EGP138 by InstaPay to <strong>studio@instapay</strong>");
    expect(customer?.html).toContain(res.body.order.order_code);
    expect(mail.find((m) => m !== customer)?.html).toContain("Check it arrived before you confirm the order");
  });

  it("refuses cash", async () => {
    const calls = stubServices();
    const res = await placeOrder({ payment: { method: "cod" } });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("InstaPay, Telda or mobile wallet");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it.each(["", "ADD_ME", " add_me "])("points to WhatsApp when a method's details aren't filled in (%j)", async (value) => {
    vi.stubEnv("WALLET_NUMBER", value);
    const calls = stubServices();
    const res = await placeOrder({ payment: { method: "wallet" } });
    expect(res.body.payTo).toBeNull();
    const customer = calls.map((c) => c.body).find((b) => String(b?.to).includes("test@example.com"));
    expect(customer?.html).toContain("Message us on WhatsApp and we'll send you the mobile wallet details");
  });
});

describe("cancelling an order", () => {
  const cancel = async () => {
    const { handler } = await import("../../api/orders-cancel.js");
    return handler({ httpMethod: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ orderId: ORDER }) });
  };
  it("is possible before the studio confirms the deposit", async () => {
    stubServices();
    expect((await cancel()).statusCode).toBe(200);
  });
  it("is refused once the order is confirmed", async () => {
    const calls = stubServices({ orderStatus: "confirmed" });
    const res = await cancel();
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("WhatsApp");
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });
});
