import { useEffect } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Sheet, SheetClose, SheetDescription, SheetOverlay, SheetPortal, SheetTitle } from "@/components/ui/sheet";
import { useCartProducts } from "@/hooks/use-cart-products";
import { useCart } from "@/lib/cart-context";
import { formatEGP } from "@/lib/catalog-format";
import CartLine from "./CartLine";

/** The cart, sliding in from the right: full screen on phones, a side panel from 640px up. */
export default function CartPanel() {
  const { cartOpen, setCartOpen, productCart, getProductSubtotal } = useCart();
  const { resolve, loading } = useCartProducts(cartOpen);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const count = productCart.reduce((sum, item) => sum + Math.max(1, item.qty || 1), 0);
  const close = () => setCartOpen(false);

  // The "Added" message has done its job, and on phones it would sit on the Checkout button.
  useEffect(() => {
    if (cartOpen) toast.dismiss();
  }, [cartOpen]);

  // Leaving the page any way at all, including the browser's Back button, closes the panel.
  useEffect(() => () => setCartOpen(false), [pathname, setCartOpen]);

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetPortal>
        <SheetOverlay className="bg-black/65" />
        <DialogPrimitive.Content className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-border bg-background data-[state=open]:duration-300 data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right focus:outline-none sm:max-w-[460px] sm:border-l">
          <div className="flex items-center justify-between gap-4 border-b border-border py-3 pl-5 pr-2">
            <div className="flex items-baseline gap-2">
              <SheetTitle className="text-2xl font-bold tracking-[-0.02em]">Your cart</SheetTitle>
              <SheetDescription className={count ? "text-base" : "sr-only"}>
                {count ? `${count} ${count === 1 ? "item" : "items"}` : "Nothing in here yet."}
              </SheetDescription>
            </div>
            <SheetClose className="inline-flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground" aria-label="Close cart">
              <X className="h-5 w-5" />
            </SheetClose>
          </div>

          {productCart.length === 0 ? (
            <div className="p-5">
              <p className="font-semibold">Nothing in here yet.</p>
              <p className="mt-1 text-muted-foreground">Pick a piece and a colour, and we'll print it for you.</p>
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate("/products");
                }}
                className="btn-primary mt-5 w-full"
              >
                Browse the shop
              </button>
            </div>
          ) : (
            <>
              <ul className="ruled min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
                {productCart.map((item) => (
                  <CartLine key={item.id} item={item} product={resolve(item.brand, item.productId)} loading={loading} onNavigate={close} />
                ))}
              </ul>
              <div className="border-t border-border bg-card px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="text-2xl font-bold tracking-[-0.02em]">{formatEGP(getProductSubtotal())}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Delivery is confirmed after you order. 50% deposit by InstaPay, Telda or mobile wallet.</p>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    sessionStorage.setItem("productCartCheckout", "true");
                    navigate("/product-checkout");
                  }}
                  className="btn-primary mt-4 w-full"
                >
                  Checkout
                </button>
                <button type="button" onClick={close} className="mt-1 min-h-11 w-full text-[15px] text-muted-foreground hover:text-foreground">
                  Keep shopping
                </button>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </SheetPortal>
    </Sheet>
  );
}
