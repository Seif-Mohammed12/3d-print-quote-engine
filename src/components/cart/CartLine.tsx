import { Minus, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import ProductPhoto from "@/components/catalog/ProductPhoto";
import type { Product, ProductColor } from "@/lib/brand-catalog";
import { useCart, type ProductCartItem } from "@/lib/cart-context";
import { formatEGP, imagesForSelection, productHref } from "@/lib/catalog-format";
import { cn } from "@/lib/utils";
import { preOrderFor } from "../../../shared/pre-order.js";

function Colour({ color, name, note }: { color?: ProductColor; name?: string; note?: string }) {
  const label = color?.name || name;
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      {color ? <span className="h-3 w-3 shrink-0 border border-white/20" style={{ background: color.hex }} aria-hidden="true" /> : null}
      {label}
      {note ? ` ${note}` : ""}
    </span>
  );
}

type CartLineProps = {
  item: ProductCartItem;
  product?: Product;
  loading: boolean;
  /** The full cart page has room for a bigger photo. */
  large?: boolean;
  /** Called when the customer follows the product link, so the panel can close. */
  onNavigate?: () => void;
};

/** One product in the cart: photo, name, choices, quantity and price. Used by the panel and the cart page. */
export default function CartLine({ item, product, loading, large = false, onNavigate }: CartLineProps) {
  const { updateProductQty, removeProductFromCart } = useCart();
  const qty = Math.max(1, item.qty || 1);
  const name = product?.name || item.productName || (loading ? "Loading product..." : "Product unavailable");
  const photo = product
    ? imagesForSelection(product, item.primaryColorId, (item.options || []).map((o) => o.valueId).filter(Boolean))[0]
    : undefined;
  const primary = product?.primaryColors.find((c) => c.id === item.primaryColorId);
  const secondary = product?.secondaryColors.find((c) => c.id === item.secondaryColorId);
  const stepButton =
    "inline-flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

  return (
    <li className={cn("grid grid-cols-[96px_1fr] gap-4 py-5", large ? "sm:grid-cols-[176px_1fr] sm:gap-6" : "sm:grid-cols-[112px_1fr]")}>
      <div className="aspect-[4/3] self-start overflow-hidden bg-card">{photo ? <ProductPhoto src={photo} alt="" sizes="160px" /> : null}</div>
      <div className="min-w-0">
        <div className={cn("flex items-start justify-between gap-3 font-semibold leading-tight", large && "sm:text-lg")}>
          <p className="min-w-0">
            {product ? (
              <Link to={productHref(product)} onClick={onNavigate} className="hover:underline hover:decoration-ink hover:decoration-2 hover:underline-offset-4">
                {name}
              </Link>
            ) : (
              name
            )}
            {item.isBundle ? <span className="ml-2 text-sm font-normal text-ink">Bundle</span> : null}
          </p>
          <p className="shrink-0">{formatEGP(item.unitPrice * qty)}</p>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <Colour color={primary} name={item.primaryColorName} />
          <Colour color={secondary} name={item.secondaryColorName} note="accent" />
          {item.options?.map((o) => (
            <span key={o.groupId}>
              {o.groupName}: <bdi>{o.valueLabel}</bdi>
            </span>
          ))}
        </div>
        {preOrderFor(product?.slug) ? <p className="mt-1 text-sm text-ink">Pre-order. {preOrderFor(product?.slug)?.timing}</p> : null}
        {item.isBundle && item.bundleItems?.length ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Includes {item.bundleItems.map((b) => `${b.name}${b.qty > 1 ? ` x${b.qty}` : ""}`).join(", ")}
          </p>
        ) : null}
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="inline-flex items-center border border-rule">
            <button type="button" disabled={qty === 1} onClick={() => updateProductQty(item.id, qty - 1)} className={stepButton} aria-label={`Decrease quantity of ${name}`}>
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-6 text-center text-sm font-semibold" aria-live="polite">
              {qty}
            </span>
            <button type="button" onClick={() => updateProductQty(item.id, qty + 1)} className={stepButton} aria-label={`Increase quantity of ${name}`}>
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => removeProductFromCart(item.id)}
            className="min-h-11 text-sm text-muted-foreground hover:text-foreground hover:underline hover:underline-offset-4"
            aria-label={`Remove ${name}`}
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}
