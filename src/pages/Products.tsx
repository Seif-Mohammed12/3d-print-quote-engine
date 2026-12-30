import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Layout from "@/components/Layout";
import QuickAddProductDialog from "@/components/QuickAddProductDialog";
import { LineLoading, SleeveLoading } from "@/components/Loading";
import ProductLink from "@/components/catalog/ProductLink";
import Sleeve from "@/components/catalog/Sleeve";
import { preOrderFor } from "../../shared/pre-order.js";
import { useProducts } from "@/hooks/use-brand-products";
import type { Product } from "@/lib/brand-catalog";
import {
  catalogueNo,
  effectivePrice,
  firstColorHex,
  formatEGP,
  hasDiscount,
  productCategoryKey,
  productCategoryLabel,
  storefrontCategories,
} from "@/lib/catalog-format";

export default function Products() {
  const [quickAddProduct, setQuickAddProduct] = useState<Product | null>(null);
  const { data: products, isPending, isError, refetch, isRefetching } = useProducts();
  const [params, setParams] = useSearchParams();
  const categories = useMemo(() => storefrontCategories(products ?? []), [products]);
  // The chosen shelf lives in the URL (?category=slug) so it can be shared; unknown values show all.
  const requested = params.get("category") || "all";
  const filter = requested === "all" || categories.some((c) => c.key === requested) || !products ? requested : "all";
  const setFilter = (id: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === "all") next.delete("category");
        else next.set("category", id);
        return next;
      },
      { replace: true }
    );

  const counts = useMemo(() => {
    const all = products ?? [];
    const c: Record<string, number> = { all: all.length };
    for (const p of all) c[productCategoryKey(p)] = (c[productCategoryKey(p)] || 0) + 1;
    return c;
  }, [products]);

  // Photographed releases first; products still waiting on a photo go to the end of their shelf.
  const visible = useMemo(() => {
    const list = (products ?? []).filter((p) => filter === "all" || productCategoryKey(p) === filter);
    return [...list].sort((a, b) => Number(b.images.length > 0) - Number(a.images.length > 0));
  }, [products, filter]);

  const filters: { id: string; label: string }[] = [{ id: "all", label: "All" }, ...categories.map((c) => ({ id: c.key, label: c.label }))];

  return (
    <Layout>
      <section className="frame pt-8 md:pt-14">
        <div className="grid gap-3 md:grid-cols-12 md:items-end">
          <h1 className="text-[40px] font-bold leading-none tracking-[-0.035em] md:col-span-5 md:text-[72px]">Shop</h1>
          <p className="max-w-lg text-muted-foreground md:col-span-7 md:justify-self-end md:text-right">
            Printed to order in PLA or PETG, in the colours you pick. About 48 hours, then Bosta delivery or pickup. 50% deposit by InstaPay, Telda or mobile wallet.
          </p>
        </div>
      </section>

      {/* Shelf filter, pinned under the bar on phones */}
      <div className="sticky top-14 z-30 mt-6 border-y border-border bg-background">
        <div className="frame flex gap-6 overflow-x-auto" role="tablist" aria-label="Filter by shelf">
          {filters.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={`relative inline-flex min-h-12 shrink-0 items-center gap-1.5 text-[15px] transition-colors ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
                <span className="text-sm text-muted-foreground">{products ? counts[f.id] || 0 : ""}</span>
                {active ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-ink" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      </div>

      <section className="frame pb-20 pt-6 md:pb-28 md:pt-10" aria-live="polite" aria-busy={isPending}>
        {isError ? (
          <div className="border border-border p-6">
            <p className="font-semibold">The catalogue didn't load.</p>
            <p className="mt-1 text-muted-foreground">Check your connection and try again, or message us on WhatsApp and we'll send the list.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => refetch()} disabled={isRefetching} className="btn-primary">
                {isRefetching ? "Trying again..." : "Try again"}
              </button>
              <a href="https://wa.me/201099228486" className="btn-secondary" rel="noopener">
                WhatsApp us
              </a>
            </div>
          </div>
        ) : isPending ? (
          <div className="grid gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <SleeveLoading delay={i * 0.3} />
                <LineLoading className="mt-5 h-6 w-2/3" />
                <LineLoading className="mt-3 h-4 w-1/3" />
                <LineLoading className="mt-5 h-11 w-full" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="border border-border p-6">
            <p className="font-semibold">Nothing on this shelf yet.</p>
            <p className="mt-1 text-muted-foreground">
              New pieces land here first. In the meantime you can{" "}
              <Link to="/quote" className="link-quiet text-foreground">
                get your own file printed
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="grid gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((product, idx) => {
              const no = catalogueNo(products, product.id);
              return (
                <li key={product.id} className="flex flex-col">
                  <ProductLink product={product} className="group block" aria-label={`${product.name}, ${formatEGP(effectivePrice(product))}`}>
                    <Sleeve
                      src={product.images[0]}
                      alt=""
                      catalogueNo={no}
                      spineHex={firstColorHex(product)}
                      spineColors={product.primaryColors.map((c) => c.hex)}
                      loading={idx < 2 ? "eager" : "lazy"}
                    />
                  </ProductLink>
                  <div className="mt-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-xl font-semibold leading-tight tracking-[-0.015em]">
                        <ProductLink product={product} className="inline-block py-2.5 hover:underline hover:decoration-ink hover:decoration-2 hover:underline-offset-4">
                          {product.name}
                        </ProductLink>
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {productCategoryLabel(product)}
                        {product.isBundle ? <span className="text-ink"> · Bundle</span> : null}
                        {product.primaryColors.length > 1 ? ` · ${product.primaryColors.length} colours` : ""}
                      </p>
                    </div>
                    <p className="shrink-0 pt-1.5 text-right">
                      <span className="block text-lg font-semibold">{formatEGP(effectivePrice(product))}</span>
                      {hasDiscount(product) ? (
                        <span className="block text-xs text-muted-foreground line-through">{formatEGP(product.basePrice)}</span>
                      ) : null}
                    </p>
                  </div>
                  {product.isBundle && product.bundleItems?.length ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Includes {product.bundleItems.map((item) => `${item.name}${item.qty > 1 ? ` x${item.qty}` : ""}`).join(", ")}
                    </p>
                  ) : null}
                  <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
                    {preOrderFor(product.slug) ? (
                      // What's ready and what's coming soon needs the whole page, not the quick add.
                      <ProductLink product={product} className="btn-primary min-h-11 text-[15px]" aria-label={`Pre-order ${product.name}`}>
                        Pre-order
                      </ProductLink>
                    ) : (
                      <button type="button" onClick={() => setQuickAddProduct(product)} className="btn-primary min-h-11 text-[15px]">
                        Add to cart
                      </button>
                    )}
                    <ProductLink product={product} className="btn-secondary min-h-11 px-4 text-[15px]">
                      Details
                    </ProductLink>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <QuickAddProductDialog
        brand={quickAddProduct?.brand || "pforge"}
        product={quickAddProduct}
        open={Boolean(quickAddProduct)}
        onOpenChange={(open) => {
          if (!open) setQuickAddProduct(null);
        }}
      />
    </Layout>
  );
}
