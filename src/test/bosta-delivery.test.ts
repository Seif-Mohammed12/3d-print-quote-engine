import { afterEach, describe, expect, it, vi } from "vitest";
import { validateShipping } from "../../api/_lib/order-pricing.js";
import { SHOP_FACTS } from "../../api/_lib/chat/shop-facts.js";
import { BOSTA_GOVERNORATES, bostaDelivery, findArea, findGovernorate } from "../../shared/bosta.js";
import { DELIVERY_GROUPS, DELIVERY_PRICE_RANGE, PRICE_ON_REQUEST, deliveryPrice, restDue } from "../../shared/delivery.js";
import { depositFor } from "../../shared/order-deposit.js";
import { orderTotal, shippingLabel } from "@/lib/admin/orders";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const address = (governorate: string, city: string) => ({ line1: "1 Test St", line2: "", city, governorate });

describe("Bosta's prices", () => {
  it("prices every governorate once, or says it has to be confirmed", () => {
    const priced = DELIVERY_GROUPS.flatMap((g) => g.governorates);
    expect(new Set(priced).size).toBe(priced.length);
    for (const g of BOSTA_GOVERNORATES.filter((x) => x.areas.length)) {
      expect([g.name, priced.includes(g.name) !== PRICE_ON_REQUEST.includes(g.name)]).toEqual([g.name, true]);
    }
    for (const name of [...priced, ...PRICE_ON_REQUEST]) expect(findGovernorate(name)?.name).toBe(name);
    expect(["Cairo", "Alexandria", "Sharqia", "Aswan", "South Sinai"].map(deliveryPrice)).toEqual([120, 125, 135, 170, null]);
    expect(DELIVERY_PRICE_RANGE).toBe("120 to 170 EGP");
    expect(SHOP_FACTS.join("\n")).toContain("Cairo, Giza: 120 EGP");
  });

  it("matches old spellings, but never guesses an empty or unknown place", () => {
    expect(findGovernorate(" القاهره ")?.name).toBe("Cairo");
    expect(findGovernorate("Behira")?.name).toBe("Beheira");
    for (const name of ["", undefined, null, "Atlantis"]) expect(findGovernorate(name)).toBeNull();
    expect(findArea(findGovernorate("Cairo"), "")).toBeNull();
    expect(findArea(null, "New Cairo")).toBeNull();
  });

  it("only takes areas Bosta reaches", () => {
    expect(bostaDelivery("Cairo", "New Cairo").value).toEqual({ governorate: "Cairo", area: "New Cairo", cost: 120, partial: false });
    expect(bostaDelivery("Alexandria", "New Cairo").error).toBeTruthy();
    expect(bostaDelivery("Matrouh", "Siwa").error).toBeTruthy();
    expect(bostaDelivery("North Sinai", "ElArish").error).toContain("doesn't deliver");
  });
});

describe("what the server records", () => {
  it("uses its own price, not the browser's", () => {
    expect(validateShipping({ method: "bosta", cost: 1, address: address("Aswan", "Qesm Aswan") }).value).toMatchObject({ provider: "Bosta", cost: 170, checkArea: true });
    expect(validateShipping({ method: "bosta", address: address("Cairo", "New Cairo") }).value).not.toHaveProperty("checkArea");
    expect(validateShipping({ method: "bosta", address: { ...address("Cairo", "New Cairo"), line1: " " } }).error).toBeTruthy();
  });

  it("takes half of the products as the deposit and leaves delivery for the rest", () => {
    expect(depositFor(275, 120)).toEqual({ percent: 50, amount: 138, balance: 257 });
    expect(depositFor(275)).toEqual({ percent: 50, amount: 138, balance: 137 });
    expect(restDue({ balance: 257, method: "bosta", cost: 120 })).toContain("257 EGP, which includes 120 EGP for delivery");
    expect(restDue({ balance: 137, method: "bosta", cost: 0 })).toContain("137 EGP, plus delivery");
    expect(restDue({ balance: 137, method: "pickup", cost: 0 })).toContain("due at pickup");
  });

  it("names the courier of new and old orders in the admin", () => {
    expect(["bosta", "aramex", "pickup"].map((method) => shippingLabel({ shipping: { method } }))).toEqual(["Bosta", "Aramex", "Pickup"]);
    expect(orderTotal({ totals: { total: 620 } } as never)).toBe(620);
  });
});

describe("placing a Bosta order", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function order(total: number, shipping: unknown) {
    vi.resetModules();
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
    vi.stubEnv("RESEND_API_KEY", "");
    const saved: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const table = new URL(String(input)).pathname.split("/").pop();
      let reply: unknown = [];
      if (table === "products") reply = [{ id: PRODUCT, name: "Cup", brand: "pforge", base_price: 275, is_published: true }];
      if (table === "orders") {
        saved.push(JSON.parse(String(init.body)));
        reply = { id: "o1", order_code: "PO-1", status: "pending", created_at: "2026-12-29T00:00:00Z" };
      }
      return new Response(JSON.stringify(reply), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const { handler } = await import("../../api/orders-create.js");
    const res = await handler({
      httpMethod: "POST",
      headers: {},
      body: JSON.stringify({
        orderType: "product", guestToken: "a".repeat(32), customer: { name: "Test", email: "test@example.com", phone: "1" },
        shipping, payment: { method: "instapay" }, items: [{ productId: PRODUCT, qty: 1 }], totals: { total },
      }),
    });
    return { status: res.statusCode, body: JSON.parse(res.body), saved: saved[0] };
  }

  it("adds delivery to the total it saves", async () => {
    const { status, body, saved } = await order(395, { method: "bosta", cost: 5, address: address("Cairo", "New Cairo") });
    expect(status).toBe(200);
    expect(body.totals).toEqual({ subtotal: 275, shipping: 120, total: 395, currency: "EGP" });
    expect(body.deposit).toEqual({ percent: 50, amount: 138, balance: 257 });
    expect(saved).toMatchObject({ shipping: { method: "bosta", cost: 120 }, totals: { total: 395 } });
  });

  it("refuses a total without delivery, and saves nothing", async () => {
    const { status, body, saved } = await order(275, { method: "bosta", cost: 0, address: address("Cairo", "New Cairo") });
    expect(status).toBe(409);
    expect(body.code).toBe("PRICE_CHANGED");
    expect(saved).toBeUndefined();
  });

  it("still takes a pickup order without a delivery cost", async () => {
    const { status, body } = await order(275, { method: "pickup" });
    expect(status).toBe(200);
    expect(body.totals.total).toBe(275);
  });
});
