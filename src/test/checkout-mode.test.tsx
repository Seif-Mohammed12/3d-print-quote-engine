import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider } from "@/lib/cart-context";
import ProductCheckout from "@/pages/ProductCheckout";
import { DELIVERY_PRICE_NOTE } from "../../shared/delivery.js";

const mocks = vi.hoisted(() => ({ createOrder: vi.fn() }));

const product = (id: string, name: string, basePrice: number) => ({
  id, name, basePrice, brand: "pforge", images: [], primaryColors: [{ id: "black", name: "Matte Black", hex: "#000" }], secondaryColors: [], optionGroups: [],
});
const PRODUCTS = [product("a", "Onami Stand", 550), product("b", "Lumo Stand", 700), product("c", "Reel Cable Winder", 150)];

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));
vi.mock("@/lib/orders-api", () => ({ createOrderRecord: mocks.createOrder }));
vi.mock("@/lib/products-api", () => ({
  fetchProductByBrandAndId: async (_brand: string, id: string) => PRODUCTS.find((p) => p.id === id),
  mapDbProductToLegacyProduct: (p: unknown) => p,
}));

const line = (id: string) => ({ id: `line-${id}`, brand: "pforge", productId: id, qty: 1, primaryColorId: "black", secondaryColorId: "", ledsEnabled: false, unitPrice: 1 });
const savedCart = () => JSON.parse(localStorage.getItem("3d-print-product-cart") || "[]");

function Where() {
  const location = useLocation();
  return <p data-testid="from">{(location.state as { from?: string } | null)?.from}</p>;
}

function open(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/product-checkout" element={<ProductCheckout />} />
            <Route path="/login" element={<Where />} />
            <Route path="/product-order-confirmation" element={<p>confirmed</p>} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </QueryClientProvider>
  );
}

const asGuest = async () => fireEvent.click(await screen.findByRole("button", { name: /guest/i }));

async function placeOrder() {
  fireEvent.change(await screen.findByPlaceholderText("Your name"), { target: { value: "TEST" } });
  fireEvent.change(screen.getByPlaceholderText("you@email.com"), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("+20 ..."), { target: { value: "01000000000" } });
  fireEvent.click(screen.getByRole("button", { name: "Place order" }));
  await screen.findByText("confirmed");
  return mocks.createOrder.mock.calls[0][0];
}

describe("what checkout is buying", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mocks.createOrder.mockReset().mockResolvedValue({ order: { id: "1", order_code: "PO-TEST" } });
    localStorage.setItem("3d-print-product-cart", JSON.stringify(["a", "b", "c"].map(line)));
    // Left by an earlier Buy now, or by the old Add to cart.
    sessionStorage.setItem("productOrderDraft", JSON.stringify({ brand: "pforge", productId: "c", qty: 1, primaryColorId: "black", secondaryColorId: "" }));
  });
  afterEach(cleanup);

  it("keeps the whole cart, also after a refresh", async () => {
    for (let visit = 0; visit < 2; visit += 1) {
      open("/product-checkout");
      await asGuest();
      for (const p of PRODUCTS) expect(await screen.findByText(p.name)).toBeInTheDocument();
      expect(screen.getAllByText("1400 EGP").length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it("orders the whole cart, then empties it", async () => {
    open("/product-checkout");
    await asGuest();
    const order = await placeOrder();
    expect(order.items.map((i: { name: string }) => i.name)).toEqual(PRODUCTS.map((p) => p.name));
    expect(order.totals.subtotal).toBe(1400);
    await waitFor(() => expect(savedCart()).toEqual([]));
  });

  it("buys one product with Buy now and leaves the cart alone", async () => {
    open("/product-checkout?mode=buy-now");
    await asGuest();
    expect(await screen.findByText("Reel Cable Winder")).toBeInTheDocument();
    expect(screen.queryByText("Lumo Stand")).toBeNull();
    const order = await placeOrder();
    expect(order.product.name).toBe("Reel Cable Winder");
    await waitFor(() => expect(sessionStorage.getItem("productOrderDraft")).toBeNull());
    expect(savedCart()).toHaveLength(3);
  });

  it("comes back to the same order after signing in", async () => {
    open("/product-checkout?mode=buy-now");
    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    expect(screen.getByTestId("from").textContent).toBe("/product-checkout?mode=buy-now");
  });

  it("adds Bosta's price for the governorate and orders to a listed area", async () => {
    open("/product-checkout");
    await asGuest();
    fireEvent.click(await screen.findByRole("button", { name: "Bosta delivery" }));
    expect(screen.getAllByText("Choose your governorate").length).toBeGreaterThan(1);
    expect(screen.getByLabelText("Area *")).toBeDisabled();
    expect(screen.getByText(DELIVERY_PRICE_NOTE)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Governorate *"), { target: { value: "Aswan" } });
    expect(screen.getByText("1570 EGP")).toBeInTheDocument();
    // Another governorate clears the area and changes the price.
    fireEvent.change(screen.getByLabelText("Governorate *"), { target: { value: "Cairo" } });
    fireEvent.change(screen.getByLabelText("Area *"), { target: { value: "New Cairo" } });
    fireEvent.change(screen.getByLabelText("Address line 1 *"), { target: { value: "1 Test St" } });
    expect(screen.getByText("1520 EGP")).toBeInTheDocument();
    expect(screen.getByText("700 EGP", { selector: "span" })).toBeInTheDocument();
    const order = await placeOrder();
    expect(order.shipping).toEqual({ method: "bosta", provider: "Bosta", cost: 120, address: { line1: "1 Test St", line2: "", city: "New Cairo", governorate: "Cairo" } });
    expect(order.totals).toMatchObject({ subtotal: 1400, shipping: 120, total: 1520 });
  });

  it("says when the delivery cost isn't known instead of 0 EGP", async () => {
    open("/product-checkout");
    await asGuest();
    fireEvent.click(await screen.findByRole("button", { name: "Bosta delivery" }));
    fireEvent.change(screen.getByLabelText("Governorate *"), { target: { value: "South Sinai" } });
    expect(screen.getByText("Not included yet")).toBeInTheDocument();
    expect(screen.getByText("Total before delivery")).toBeInTheDocument();
    expect(screen.queryByText("0 EGP")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pickup" }));
    expect(screen.getAllByText("Free (pickup)").length).toBeGreaterThan(0);
    expect(screen.queryByText(DELIVERY_PRICE_NOTE)).toBeNull();
  });
});
