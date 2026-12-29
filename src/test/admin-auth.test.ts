import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const CUSTOMER = "22222222-2222-4222-8222-222222222222";
const tokenFor = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.x`;

/** Supabase says the token belongs to `realUser` (or nobody); only ADMIN has an admin row. */
function stubSupabase(realUser: string | null) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (url.pathname.endsWith("/user")) return realUser ? reply(200, { id: realUser, email: "a@b.co" }) : reply(401, { message: "bad token" });
    return reply(200, url.searchParams.get("id") === `eq.${ADMIN}` ? [{ id: ADMIN, role: "admin" }] : []);
  });
}

const request = (sub: string) => ({ httpMethod: "GET", headers: { authorization: `Bearer ${tokenFor(sub)}` } });
async function check(sub: string) {
  const { requireAdmin } = await import("../../api/_lib/admin-auth.js");
  const { handler } = await import("../../api/user-role.js");
  const role = await handler(request(sub));
  return { admin: await requireAdmin(request(sub)), role: { status: role.statusCode, ...JSON.parse(role.body) } };
}

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SUPABASE_URL", "https://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.stubEnv("ADMIN_EMAILS", "");
  vi.stubEnv("ADMIN_EMAIL", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("checking the token and the role side by side", () => {
  it("lets an admin in", async () => {
    stubSupabase(ADMIN);
    const res = await check(ADMIN);
    expect(res.admin).toMatchObject({ ok: true, role: "admin" });
    expect(res.role).toMatchObject({ status: 200, role: "admin" });
  });

  it("refuses a made-up token that names an admin", async () => {
    stubSupabase(null);
    const res = await check(ADMIN);
    expect(res.admin).toMatchObject({ ok: false, response: { statusCode: 401 } });
    expect(res.role.status).toBe(401);
    expect(res.role.role).toBeUndefined();
  });

  it("goes by who Supabase says it is, not by what the token claims", async () => {
    stubSupabase(CUSTOMER);
    const res = await check(ADMIN);
    expect(res.admin).toMatchObject({ ok: false, response: { statusCode: 403 } });
    expect(res.role).toMatchObject({ status: 200, role: null, isAdmin: false });
  });
});
