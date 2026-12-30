import { Link, useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import CartLine from "@/components/cart/CartLine";
import { useCartProducts } from "@/hooks/use-cart-products";
import { useCart } from "@/lib/cart-context";
import { formatEGP } from "@/lib/catalog-format";
import { preOrderFor } from "../../shared/pre-order.js";
import { DELIVERY_PRICE_RANGE } from "../../shared/delivery.js";

export default function ProductCart() {
  const navigate = useNavigate();
  const { productCart, clearProductCart, getProductSubtotal } = useCart();
  const { resolve, loading } = useCartProducts();
  const preOrders = productCart.map((item) => preOrderFor(resolve(item.brand, item.productId)?.slug)).filter((entry) => entry !== null);
  const preOrderTiming = [...new Set(preOrders.map((entry) => entry.timing))].join(" ");
  const printed = !preOrders.length
    ? "To order, in about 48 hours"
    : preOrders.length === productCart.length
      ? `Pre-order. ${preOrderTiming}`
      : `About 48 hours. The pre-order in your cart: ${preOrderTiming}`;
  const count = productCart.reduce((sum, item) => sum + Math.max(1, item.qty || 1), 0);

  return (
    <Layout>
      <section className="frame pb-20 pt-8 md:pb-28 md:pt-14">
        <h1 className="text-[40px] font-bold leading-none tracking-[-0.035em] md:text-[72px]">Your cart</h1>

        {productCart.length === 0 ? (
          <div className="mt-8 border-t border-border pt-6">
            <p className="font-semibold">Nothing in here yet.</p>
            <p className="mt-1 text-muted-foreground">Pick a piece and a colour, and we'll print it for you.</p>
            <Link to="/products" className="btn-primary mt-5">
              Browse the shop
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 md:mt-12 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <ul className="ruled border-y border-border">
                {productCart.map((item) => (
                  <CartLine key={item.id} item={item} product={resolve(item.brand, item.productId)} loading={loading} large />
                ))}
              </ul>
              <div className="mt-2 flex items-center justify-between gap-4 text-[15px]">
                <Link to="/products" className="link-quiet inline-flex min-h-11 items-center">
                  Keep shopping
                </Link>
                <button type="button" onClick={clearProductCart} className="min-h-11 text-muted-foreground hover:text-foreground">
                  Clear cart
                </button>
              </div>
            </div>

            <aside className="lg:col-span-5" aria-label="Order summary">
              <div className="panel p-5 md:p-6 lg:sticky lg:top-20">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-muted-foreground">
                    Subtotal, {count} {count === 1 ? "item" : "items"}
                  </span>
                  <span className="text-[28px] font-bold tracking-[-0.02em]">{formatEGP(getProductSubtotal())}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigate("/product-checkout");
                  }}
                  className="btn-primary mt-5 w-full"
                >
                  Checkout
                </button>
                <dl className="ruled mt-6 border-t border-border text-[15px]">
                  {[
                    ["Printed", printed],
                    ["Pay", "50% deposit, by InstaPay, Telda or mobile wallet"],
                    ["Delivery", `Bosta, ${DELIVERY_PRICE_RANGE} for most areas, or free pickup in New Cairo`],
                  ].map(([term, text]) => (
                    <div key={term} className="grid grid-cols-[88px_1fr] gap-4 py-3 last:pb-0">
                      <dt className="text-muted-foreground">{term}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </aside>
          </div>
        )}
      </section>
    </Layout>
  );
}
