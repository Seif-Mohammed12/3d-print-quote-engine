import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshesCatalogue } from "../../api/_lib/catalogue-cache.js";

const context = { clientContext: { custom: { purge_api_token: "purge-token" } } };
const answer = (statusCode: number) => async () => ({ statusCode, headers: {}, body: "{}" });

// The test browser has no such timer; the server these run on does.
AbortSignal.timeout ??= () => new AbortController().signal;

beforeEach(() => vi.stubEnv("SITE_ID", "site-1"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("clearing the kept product list", () => {
  it("clears it after a save, and after a save that failed halfway", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    for (const status of [200, 500]) await refreshesCatalogue(answer(status))({ httpMethod: "POST" }, context);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.netlify.com/api/v1/purge");
    expect(JSON.parse(String(init.body))).toEqual({ site_id: "site-1", cache_tags: ["products-catalog"] });
  });

  it("does nothing for people who aren't allowed to make the change", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const status of [401, 403, 405]) await refreshesCatalogue(answer(status))({ httpMethod: "POST" }, context);
    await refreshesCatalogue(answer(200))({ httpMethod: "OPTIONS" }, context);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never turns a saved change into an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    expect((await refreshesCatalogue(answer(200))({ httpMethod: "POST" }, context)).statusCode).toBe(200);
    expect((await refreshesCatalogue(answer(200))({ httpMethod: "POST" }, undefined)).statusCode).toBe(200);
  });

  it("covers every admin function that changes products, categories or colours", () => {
    const files = fs.readdirSync("api").filter((f) => /^admin-(bundle|categor|color|product)/.test(f) && f !== "admin-products-list.js");
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(fs.readFileSync(`api/${f}`, "utf8"), f).toContain("handler = refreshesCatalogue(");
  });
});
