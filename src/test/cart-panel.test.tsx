import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CartPanel from "@/components/cart/CartPanel";
import { CartProvider, useCart } from "@/lib/cart-context";

vi.mock("@/lib/products-api", () => ({ fetchPublicProducts: async () => [], mapDbProductToLegacyProduct: (p: unknown) => p }));

const line = {
  id: "line-1",
  brand: "pforge",
  productId: "p1",
  productName: "Sofa Armrest Tray",
  qty: 1,
  primaryColorId: "matte-black",
  secondaryColorId: "",
  primaryColorName: "Matte Black",
  ledsEnabled: false,
  options: [{ groupId: "g", groupName: "Armrest Size", valueId: "v", valueLabel: "15 cm", priceDelta: 0 }],
  unitPrice: 1050,
};

function Opener() {
  const { setCartOpen } = useCart();
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => setCartOpen(true)}>open</button>
      <button onClick={() => navigate(-1)}>back</button>
    </>
  );
}

function openCart(items: unknown[]) {
  localStorage.setItem("3d-print-product-cart", JSON.stringify(items));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <MemoryRouter initialEntries={["/products", "/"]}>
          <Routes>
            <Route path="/" element={<Opener />} />
            <Route path="/products" element={<p>shop page</p>} />
            <Route path="/product-checkout" element={<p>checkout page</p>} />
          </Routes>
          <CartPanel />
        </MemoryRouter>
      </CartProvider>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("open"));
}

describe("cart panel", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("shows the colour, options and price, and updates with the quantity", () => {
    openCart([line]);
    expect(screen.getByText("Matte Black")).toBeInTheDocument();
    expect(screen.getByText("15 cm")).toBeInTheDocument();
    expect(screen.getByLabelText(/Decrease quantity/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Increase quantity/));
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(screen.getAllByText("2,100 EGP")).toHaveLength(2);
  });

  it("shows the empty message once the last item is removed", () => {
    openCart([line]);
    fireEvent.click(screen.getByLabelText("Remove Sofa Armrest Tray"));
    expect(screen.getByRole("button", { name: "Browse the shop" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Checkout" })).toBeNull();
  });

  it("goes to checkout with the cart", async () => {
    openCart([line]);
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    await waitFor(() => expect(screen.getByText("checkout page")).toBeInTheDocument());
    expect(sessionStorage.getItem("productCartCheckout")).toBe("true");
    expect(screen.queryByText("Your cart")).toBeNull();
  });

  it("closes and frees the page when the customer goes back", async () => {
    openCart([line]);
    fireEvent.click(screen.getByText("back"));
    expect(await screen.findByText("shop page")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Your cart")).toBeNull());
    expect(document.body.style.pointerEvents).not.toBe("none");
  });
});
