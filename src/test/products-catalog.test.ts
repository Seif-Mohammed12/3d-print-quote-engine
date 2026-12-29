import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { status: number; body: unknown };
const down: Reply = {
  status: 503,
  body: { code: "PGRST002", message: "Could not query the database for the schema cache. Retrying.", details: null, hint: null },
};
const tables: Record<string, unknown[]> = {
  products: [{ id: "p1", slug: "dock", name: "Dock", base_price: 250, is_published: true }],
  product_categories: [],
  color_library: [],
  product_images: [],
  product_colors: [],
  product_option_groups: [
    {
      id: "g1",
      product_id: "p1",
      name: "AirPods and charger",
      display_type: "dropdown",
      is_required: true,
      product_option_values: [{ id: "v1", group_id: "g1", label: "AirPods Pro 3, 6 mm charger", price_delta: 0, is_available: true }],
    },
  ],
};

/** Answers like Supabase does; `failures` lists replies a table gives before it works. */
function stubDatabase(failures: Record<string, Reply[]> = {}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const table = new URL(String(input instanceof Request ? input.url : input)).pathname.split("/").pop() as string;
    calls.push(table);
    const reply = failures[table]?.shift() || { status: 200, body: tables[table] };
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

async function load() {
  const { handler } = await import("../../api/products-catalog.js");
  const res = await handler({ httpMethod: "GET", queryStringParameters: {} });
  return { status: res.statusCode, headers: res.headers as Record<string, string>, body: JSON.parse(res.body) };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", "https://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("products-catalog", () => {
  it("returns products with their options and lets Netlify serve a kept copy while it fetches a new one", async () => {
    stubDatabase();
    const res = await load();
    expect(res.status).toBe(200);
    expect(res.body.products[0].optionGroups[0].values[0].label).toBe("AirPods Pro 3, 6 mm charger");
    expect(res.headers["Netlify-CDN-Cache-Control"]).toMatch(/durable, max-age=60, stale-while-revalidate=86400/);
  });

  it("tries again when the database is briefly unavailable", async () => {
    const calls = stubDatabase({ products: [down] });
    expect((await load()).status).toBe(200);
    expect(calls.filter((t) => t === "products")).toHaveLength(2);
  });

  it.each(["products", "product_option_groups"])("reports a lasting failure of %s and never keeps it", async (table) => {
    stubDatabase({ [table]: [down, down, down] });
    const res = await load();
    expect(res.status).toBe(500);
    expect(res.headers["Netlify-CDN-Cache-Control"]).toBeUndefined();
    expect(res.headers["Cache-Control"]).toBe("no-store");
  });

  it("doesn't repeat a read that can't succeed, and still works without the options table", async () => {
    const missing = { status: 404, body: { code: "PGRST205", message: "Could not find the table in the schema cache" } };
    const calls = stubDatabase({ product_option_groups: [missing] });
    const res = await load();
    expect(res.body.products[0].optionGroups).toEqual([]);
    expect(calls.filter((t) => t === "product_option_groups")).toHaveLength(1);
  });
});
