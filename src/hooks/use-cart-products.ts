import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useCart } from "@/lib/cart-context";
import { getProduct } from "@/lib/product-order";
import { fetchPublicProducts, mapDbProductToLegacyProduct } from "@/lib/products-api";
import { cacheProducts } from "@/lib/runtime-product-cache";
import type { BrandId, Product } from "@/lib/brand-catalog";

/** Live catalogue details (name, photos, colours) for whatever is in the product cart. */
export function useCartProducts(enabled = true) {
  const { productCart } = useCart();
  const brands = useMemo(() => Array.from(new Set(productCart.map((item) => item.brand))) as BrandId[], [productCart]);

  const queries = useQueries({
    queries: brands.map((brand) => ({
      queryKey: ["brand-products", brand],
      queryFn: async () => {
        const live = await fetchPublicProducts(brand);
        const mapped = live.map(mapDbProductToLegacyProduct);
        cacheProducts(brand, mapped);
        return mapped;
      },
      staleTime: 5 * 60_000,
      gcTime: 30 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      enabled,
    })),
  });

  const resolve = (brand: BrandId, productId: string): Product | undefined =>
    queries[brands.indexOf(brand)]?.data?.find((p) => p.id === productId) || getProduct(brand, productId) || undefined;

  return { resolve, loading: queries.some((q) => q.isPending) };
}
