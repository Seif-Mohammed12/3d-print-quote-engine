import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/pages/Home";
import ProductDetail from "@/pages/ProductDetail";
import { toCatalogueEntry } from "../../api/_lib/chat/catalogue.js";
import { buildAdminOrderHtml, buildCustomerOrderHtml } from "../../api/_lib/order-email.js";
import { priceProductOrder } from "../../api/_lib/order-pricing.js";
import { PANELS_SLUG, preOrderFor } from "../../shared/pre-order.js";

const shop = vi.hoisted(() => ({ products: undefined as unknown, add: vi.fn() }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/use-brand-products", () => ({ useProducts: () => ({ data: shop.products, isPending: !shop.products, isError: false }) }));
vi.mock("@/lib/cart-context", () => ({ useCart: () => ({ addProductToCart: shop.add, setCartOpen: vi.fn() }) }));

const option = (id: string, label: string, isAvailable: boolean) => ({ id, label, isAvailable, priceDelta: 0, swatchHex: null });
const base = { brand: "pforge", short: "", description: "", basePrice: 1000, discount: { enabled: false, price: 0 }, images: ["/a.jpg"], imageColorIds: [null], imageOptionValueIds: [null], primaryColors: [], secondaryColors: [], isBundle: false, bundleItems: [], optionGroups: [] };
const panels = {
  ...base, id: "p", slug: PANELS_SLUG, name: "PS5 Sunset Panels",
  optionGroups: [{ id: "g", name: "Console", displayType: "buttons", isRequired: true, values: [option("slim", "PS5 Slim", true), option("pro", "PS5 Pro", false)] }],
};
const stand = { ...base, id: "s", slug: "nami-stand", name: "Nami Stand" };

const open = (slug: string) =>
  render(
    <MemoryRouter initialEntries={[`/products/${slug}`]}>
      <Routes>
        <Route path="/products/:productId" element={<ProductDetail />} />
        <Route path="/product-checkout" element={<p>checkout</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  shop.products = [panels, stand];
  sessionStorage.clear();
});
afterEach(cleanup);

describe("a pre-order product page", () => {
  it("says Pre-order instead of Buy now, and drops the 48 hours", () => {
    open(PANELS_SLUG);
    expect(screen.queryByText("Buy now")).toBeNull();
    expect(screen.queryByText(/48 hours/)).toBeNull();
    expect(screen.getByText("Made to order. Shipping starts 10 January 2027. Orders after that ship in 3 to 5 days.")).toBeTruthy();
    expect(screen.getByText(/3D renders/)).toBeTruthy();
    expect(screen.queryByText("Pick a colour")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Pre-order · / }));
    expect(screen.getByText("checkout")).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem("productOrderDraft") || "{}").options[0].valueLabel).toBe("PS5 Slim");
  });

  it("shows what is coming soon but won't let it be picked", () => {
    open(PANELS_SLUG);
    const pro = screen.getByRole("button", { name: /PS5 Pro\s*Soon/ }) as HTMLButtonElement;
    expect(pro.disabled).toBe(true);
    fireEvent.click(pro);
    expect(pro.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves every other product as it was", () => {
    open("nami-stand");
    expect(screen.getAllByText("Buy now").length).toBeGreaterThan(0);
    expect(screen.getByText(/48 hours/)).toBeTruthy();
    expect(screen.queryByText(/pre-order/i)).toBeNull();
    expect(preOrderFor("toString")).toBeNull();
    expect(preOrderFor(undefined)).toBeNull();
  });
});

describe("the home page opening", () => {
  const home = () => render(<MemoryRouter><Home /></MemoryRouter>);
  it("stays Coming soon until the panels are published", () => {
    shop.products = [stand];
    home();
    expect(screen.getByText("Coming soon")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tell me when they're out" })).toBeTruthy();
  });
  it("then sells them", () => {
    home();
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByText("Pre-order now. Ships from 10 January 2027.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Pre-order · / }).getAttribute("href")).toBe(`/products/${PANELS_SLUG}`);
  });
});

describe("orders, emails and Layla", () => {
  const ids = { product: "11111111-1111-4111-8111-111111111111", group: "22222222-2222-4222-8222-222222222222", slim: "33333333-3333-4333-8333-333333333333", pro: "44444444-4444-4444-8444-444444444444" };
  const row = { id: ids.product, slug: PANELS_SLUG, name: "PS5 Sunset Panels", base_price: 1000, is_published: true };
  const groups = [{ id: ids.group, name: "Console", display_type: "buttons", is_required: true, values: [{ id: ids.slim, label: "PS5 Slim", is_available: true }, { id: ids.pro, label: "PS5 Pro", is_available: false }] }];
  const order = (valueId: string) =>
    priceProductOrder([{ productId: ids.product, qty: 1, primaryColor: "", secondaryColor: "", options: [{ groupId: ids.group, valueId }] }] as never, { [ids.product]: row }, {}, {
      optionsByProduct: { [ids.product]: groups }, coloursByProduct: {},
    } as never);

  it("refuses a console that is only coming soon, even if the browser asks", () => {
    expect(order(ids.pro).error).toContain("isn't available right now");
  });

  it("marks the pre-order in both emails, without an empty colour row", () => {
    const { items, totals } = order(ids.slim).value!;
    expect(totals.total).toBe(1000);
    expect(items[0].preOrder).toBe("Made to order. Shipping starts 10 January 2027. Orders after that ship in 3 to 5 days.");
    const mail = { orderCode: "PO-20261230-AB3D", customer: { name: "T", email: "t@example.com" }, shipping: { method: "pickup" }, payment: { method: "instapay" }, items, totals };
    for (const build of [buildAdminOrderHtml, buildCustomerOrderHtml]) {
      expect(build(mail as never)).toContain("Pre-order. Made to order. Shipping starts 10 January 2027. Orders after that ship in 3 to 5 days.");
      expect(build(mail as never)).not.toContain("Primary color");
    }
  });

  it("tells Layla the 48 hours doesn't apply, and hides what's only coming soon from the choices", () => {
    const { forPrompt } = toCatalogueEntry({ ...row, in_stock: true, options: [{ name: "Console", values: groups[0].values }] });
    expect(forPrompt.preOrder).toMatch(/48 hours does not apply.*10 January 2027.*3 to 5 days/);
    expect(forPrompt.options?.[0].choices).toEqual([{ label: "PS5 Slim" }]);
    expect(toCatalogueEntry({ ...row, slug: "nami-stand" }).forPrompt.preOrder).toBeUndefined();
  });
});
