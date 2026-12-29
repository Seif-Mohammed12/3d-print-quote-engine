import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: string, session: unknown) => void;
const mocks = vi.hoisted(() => ({ listener: null as Listener | null, claim: vi.fn(async () => ({ updated: 0 })), from: vi.fn() }));

vi.mock("@/lib/orders-api", () => ({ claimGuestOrders: mocks.claim }));
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: mocks.from,
    auth: {
      onAuthStateChange: (cb: Listener) => {
        mocks.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));

import { AuthProvider, useAuth } from "@/lib/auth-context";

const CACHE_KEY = "3d-print-it-admin-role-cache";
const DAY = 24 * 60 * 60 * 1000;
const session = (token = "t1") => ({ access_token: token, user: { id: "u1" } });
const remember = (ageMs: number) => localStorage.setItem(CACHE_KEY, JSON.stringify({ userId: "u1", role: "admin", expiresAt: Date.now() + DAY - ageMs }));

function Show() {
  const { user, adminRole, roleResolved } = useAuth();
  return <p>{`${user?.id ?? "nobody"} ${adminRole ?? "none"} ${roleResolved ? "ready" : "checking"}`}</p>;
}
const announce = (event: string, value: unknown) => act(async () => {
  mocks.listener?.(event, value);
  await new Promise((r) => setTimeout(r, 5));
});
const roleServer = (role: string | null, status = 200) => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ role }), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

beforeEach(() => {
  localStorage.clear();
  mocks.claim.mockClear();
  mocks.from.mockReset();
  render(<AuthProvider><Show /></AuthProvider>);
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in", () => {
  it("asks for the role once, however often the same sign-in is announced", async () => {
    const fetch = roleServer("admin");
    await announce("INITIAL_SESSION", session());
    await announce("SIGNED_IN", session());
    await announce("SIGNED_IN", session());
    await waitFor(() => screen.getByText("u1 admin ready"));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.claim).toHaveBeenCalledTimes(1);
  });

  it("takes 'no role' as the answer for a customer, without asking the database again", async () => {
    const fetch = roleServer(null);
    await announce("INITIAL_SESSION", session());
    await waitFor(() => screen.getByText("u1 none ready"));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("uses a recent remembered role without asking", async () => {
    remember(60_000);
    const fetch = roleServer("admin");
    await announce("INITIAL_SESSION", session());
    screen.getByText("u1 admin ready");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows an older remembered role at once, then drops it if it was taken away", async () => {
    remember(60 * 60_000);
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => { answer = resolve; }));
    await announce("INITIAL_SESSION", session());
    screen.getByText("u1 admin ready");
    await act(async () => answer(new Response(JSON.stringify({ role: null }))));
    await waitFor(() => screen.getByText("u1 none ready"));
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
  });

  it("checks again when the sign-in is renewed, and ignores an answer that lands after signing out", async () => {
    remember(60_000);
    let answer: (r: Response) => void = () => {};
    const fetch = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; }));
    vi.stubGlobal("fetch", fetch);
    await announce("INITIAL_SESSION", session());
    await announce("TOKEN_REFRESHED", session("t2"));
    expect(fetch).toHaveBeenCalledTimes(1);
    screen.getByText("u1 admin ready");
    await announce("SIGNED_OUT", null);
    await act(async () => answer(new Response(JSON.stringify({ role: "admin" }))));
    screen.getByText("nobody none ready");
  });

  it("follows another tab instead of getting stuck on 'checking'", async () => {
    roleServer(null);
    await announce("INITIAL_SESSION", session());
    await waitFor(() => screen.getByText("u1 none ready"));
    remember(0);
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: CACHE_KEY })));
    screen.getByText("u1 admin ready");
  });
});
