import type { Product } from "@/lib/brand-catalog";
import { effectivePrice, formatEGP, hasDiscount } from "@/lib/catalog-format";
import { preOrderFor } from "../../../shared/pre-order.js";
import ProductLink from "./ProductLink";
import ProductPhoto from "./ProductPhoto";

type CatalogueRowProps = {
  product: Product;
  catalogueNo: string;
};

/** One release in the ruled catalogue: number, photo thumbnail, title, colours, price. */
export default function CatalogueRow({ product, catalogueNo }: CatalogueRowProps) {
  const price = effectivePrice(product);
  return (
    <ProductLink
      product={product}
      className="group grid grid-cols-[80px_1fr_auto] items-center gap-3 py-4 md:grid-cols-[64px_112px_1fr_auto_88px] lg:grid-cols-[88px_112px_1fr_140px_120px] md:gap-6"
    >
      <span className="hidden text-sm text-ink md:block">{catalogueNo}</span>
      <span className="block aspect-[4/3] w-full overflow-hidden bg-black">
        {product.images[0] ? (
          <ProductPhoto src={product.images[0]} alt="" sizes="112px" />
        ) : (
          <span className="block h-full bg-card" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-ink md:hidden">{catalogueNo}</span>
        <span className="block text-lg font-semibold leading-tight tracking-[-0.01em] group-hover:underline group-hover:decoration-ink group-hover:decoration-2 group-hover:underline-offset-4">
          {product.name}
          {product.isBundle ? <span className="ml-2 text-sm font-normal text-ink">Bundle</span> : null}
          {preOrderFor(product.slug) ? <span className="ml-2 text-sm font-normal text-ink">Pre-order</span> : null}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{product.short}</span>
      </span>
      <span className="hidden text-sm text-muted-foreground md:block">
        {product.primaryColors.length ? `${product.primaryColors.length} ${product.primaryColors.length === 1 ? "colour" : "colours"}` : ""}
      </span>
      <span className="text-right">
        <span className="block font-semibold">{formatEGP(price)}</span>
        {hasDiscount(product) ? (
          <span className="block text-xs text-muted-foreground line-through">{formatEGP(product.basePrice)}</span>
        ) : null}
      </span>
    </ProductLink>
  );
}
