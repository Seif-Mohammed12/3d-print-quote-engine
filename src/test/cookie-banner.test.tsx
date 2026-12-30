import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CookieConsentBanner from "@/components/CookieConsentBanner";

const show = () => render(<MemoryRouter><CookieConsentBanner /></MemoryRouter>);
const banner = () => screen.queryByRole("button", { name: "Necessary only" });
const setFonts = (value: unknown) => Object.defineProperty(document, "fonts", { configurable: true, value });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("cookie banner", () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); Reflect.deleteProperty(document, "fonts"); });

  it("waits for the brand font so it never changes size", async () => {
    let arrive = () => {};
    setFonts({ load: () => new Promise<void>((resolve) => { arrive = resolve; }) });
    show();
    await wait(500);
    expect(banner()).toBeNull();
    arrive();
    await wait(0);
    expect(banner()).not.toBeNull();
  });

  it("still shows after 3 seconds when the font never arrives", async () => {
    setFonts({ load: () => new Promise(() => {}) });
    show();
    await wait(2900);
    expect(banner()).toBeNull();
    await wait(200);
    expect(banner()).not.toBeNull();
  });

  it("stays away once the visitor has answered", async () => {
    localStorage.setItem("cookie-consent:v1", "{}");
    show();
    await wait(4000);
    expect(banner()).toBeNull();
  });
});
