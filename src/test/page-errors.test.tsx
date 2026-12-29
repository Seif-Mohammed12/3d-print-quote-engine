import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ErrorBoundary from "@/components/ErrorBoundary";
import { rememberAuthReturn, takeAuthReturn } from "@/lib/auth-return";
import { isPageFileError, shouldReloadForNewFiles } from "@/lib/chunk-reload";
import { localStore } from "@/lib/storage";
import { buildAdminOrderHtml, buildCustomerOrderHtml } from "../../api/_lib/order-email.js";
import { PRODUCT_DETAILS } from "../../api/_lib/chat/product-details.js";
import { PRODUCT_SIZES, sizeForCustomers } from "../../shared/product-sizes.js";

const missingFile = new TypeError("Failed to fetch dynamically imported module: https://shop/assets/Quote-abc.js");
const setOnline = (value: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const blockStorage = () => {
  const denied = () => {
    throw new DOMException("denied", "SecurityError");
  };
  vi.spyOn(window, "localStorage", "get").mockImplementation(denied);
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(denied);
};

describe("a page that fails", () => {
  const Broken = () => {
    throw new Error("boom");
  };

  it("shows a message, and clears it on another page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Broken /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toHaveTextContent("This page didn't load.");
    expect(screen.getByRole("link", { name: "WhatsApp us" })).toHaveAttribute("href", expect.stringContaining("wa.me"));
    rerender(<ErrorBoundary resetKey="/b"><p>next page</p></ErrorBoundary>);
    expect(screen.getByText("next page")).toBeInTheDocument();
  });

  it("explains when the customer is offline, and doesn't reload", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setOnline(false);
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("alert")).toHaveTextContent("You look offline");
  });

  it("hides an optional part without a message", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<ErrorBoundary fallback={null}><Broken /></ErrorBoundary>);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("reloading for new page files", () => {
  it("knows the browsers' messages", () => {
    expect(isPageFileError(missingFile)).toBe(true);
    expect(isPageFileError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isPageFileError(new TypeError("error loading dynamically imported module: x"))).toBe(true);
    expect(isPageFileError(new Error("boom"))).toBe(false);
  });

  it("reloads once a minute at most, never offline, never when it can't remember", () => {
    setOnline(true);
    expect(shouldReloadForNewFiles(missingFile, 1_000_000)).toBe(true);
    expect(shouldReloadForNewFiles(missingFile, 1_005_000)).toBe(false);
    expect(shouldReloadForNewFiles(missingFile, 1_070_000)).toBe(true);
    setOnline(false);
    expect(shouldReloadForNewFiles(missingFile, 9_000_000)).toBe(false);
    setOnline(true);
    blockStorage();
    expect(shouldReloadForNewFiles(missingFile, 9_000_000)).toBe(false);
  });
});

describe("when the browser blocks saved data", () => {
  it("keeps values in memory", () => {
    blockStorage();
    expect(localStore.getItem("x")).toBeNull();
    expect(localStore.setItem("x", "1")).toBe(false);
    expect(localStore.getItem("x")).toBe("1");
    expect(localStore.keys()).toEqual(["x"]);
    localStore.removeItem("x");
    expect(localStore.getItem("x")).toBeNull();
  });
});

describe("returning after Google sign-in", () => {
  it("goes back once, and only to a page of this site", () => {
    rememberAuthReturn("/product-checkout?mode=buy-now");
    expect(takeAuthReturn()).toBe("/product-checkout?mode=buy-now");
    expect(takeAuthReturn()).toBeNull();
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", undefined]) {
      rememberAuthReturn("/orders");
      rememberAuthReturn(bad);
      expect(takeAuthReturn()).toBeNull();
    }
  });
});

describe("sizes", () => {
  it("shows confirmed sizes only, while the assistant keeps every note", () => {
    expect(sizeForCustomers("nami-stand")).toContain("17 cm tall");
    expect(sizeForCustomers("nami-stand")).not.toContain("Not confirmed");
    for (const slug of ["sofa-armrest-tray", "ribbed-propagation-vase", "unknown", undefined]) expect(sizeForCustomers(slug)).toBe("");
    expect(PRODUCT_DETAILS["nami-stand"]).toContain("Not confirmed for tablets.");
    expect(PRODUCT_DETAILS["sofa-armrest-tray"]).toContain("not confirmed");
    for (const { text = "" } of Object.values(PRODUCT_SIZES)) expect(text).not.toMatch(/the customer|the studio|not confirmed|estimate/i);
  });
});

describe("delivery in order emails", () => {
  const order = (method: string) => ({
    orderCode: "PO-1", customer: { name: "A" }, items: [], shipping: { method, address: null }, payment: { method: "instapay" }, totals: { subtotal: 500, shipping: 0, total: 500 },
  });
  it("shows Bosta's price, inside the total and the rest", () => {
    const paid = {
      ...order("bosta"),
      payment: { method: "instapay", deposit: { percent: 50, amount: 250, balance: 370 } },
      totals: { subtotal: 500, shipping: 120, total: 620 },
    };
    for (const build of [buildAdminOrderHtml, buildCustomerOrderHtml]) {
      expect(build(paid as never)).toContain("Shipping: EGP120");
      expect(build(paid as never)).toContain("Total: EGP620");
      expect(build(order("bosta") as never)).toContain("Shipping: Not included yet");
    }
    expect(buildCustomerOrderHtml(paid as never)).toContain("The other EGP370, which includes EGP120 for delivery, is due before we ship.");
    expect(buildCustomerOrderHtml(paid as never)).toContain("Delivery can cost more for some orders");
    expect(buildCustomerOrderHtml(order("pickup") as never)).not.toContain("can cost more");
  });
  it("never calls an older delivery order free, or names Aramex", () => {
    for (const build of [buildAdminOrderHtml, buildCustomerOrderHtml]) {
      const aramex = build(order("aramex") as never);
      expect(aramex).toContain("Shipping: Not included yet");
      expect(aramex).toContain("Total before delivery: EGP500");
      expect(aramex).not.toMatch(/aramex/i);
      expect(build(order("pickup") as never)).toContain("Shipping: Free (pickup)");
    }
  });
});
