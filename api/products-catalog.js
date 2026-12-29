import { json } from "./_lib/http.js";
import { getSupabaseForPublicRead } from "./_lib/supabase-admin.js";
import { isMissingSchema } from "./_lib/schema.js";
import { readWithRetry } from "./_lib/read-retry.js";
import { LIMITS } from "./_lib/order-pricing.js";

// Netlify keeps one copy of a successful answer for all visitors: fresh for 30 seconds, then served
// for up to 30 more while it fetches a new one. Admin changes show in the shop within about a minute.
// Only for this public list; checkout reads prices from the database itself. Errors are never kept.
const CACHE_HEADERS = {
  "Netlify-CDN-Cache-Control": "public, durable, max-age=30, stale-while-revalidate=30",
  "Netlify-Vary": "query=brand",
};

function mapColour(c, outOfStock) {
  return { id: c.color_id, name: c.name, hex: c.hex, ...(outOfStock.has(c.color_id) ? { outOfStock: true } : {}) };
}

function mapProduct(row, { imagesByProduct, colorsByProduct, optionsByProduct, categoriesById, outOfStock }) {
  const colors = colorsByProduct[row.id] || [];
  const images = imagesByProduct[row.id] || [];
  const category = row.category_id ? categoriesById[row.category_id] : null;
  return {
    id: row.id,
    slug: row.slug,
    brand: row.brand,
    name: row.name,
    short: row.short,
    description: row.description,
    basePrice: Number(row.base_price || 0),
    discount: {
      enabled: Boolean(row.discount_enabled),
      price: row.discount_price == null ? 0 : Number(row.discount_price),
    },
    stockQty: Number(row.stock_qty || 0),
    inStock: Boolean(row.in_stock),
    isPublished: Boolean(row.is_published),
    sortOrder: Number(row.sort_order || 0),
    isBundle: Boolean(row.is_bundle),
    bundleItems: row.bundle_items || [],
    category: category ? { id: category.id, slug: category.slug, name: category.name, sortOrder: Number(category.sort_order || 0) } : null,
    images: images.map((img) => img.image_url),
    // Colour and option value shown in each photo, parallel to `images`; null for general shots.
    imageColorIds: images.map((img) => img.color_id ?? null),
    imageOptionValueIds: images.map((img) => img.option_value_id ?? null),
    primaryColors: colors.filter((c) => c.role === "primary").map((c) => mapColour(c, outOfStock)),
    secondaryColors: colors.filter((c) => c.role === "secondary").map((c) => mapColour(c, outOfStock)),
    optionGroups: optionsByProduct[row.id] || [],
  };
}

/** Optional reads for tables added by 20261118_admin_workspace.sql: empty until it's run. */
async function optional(makeQuery) {
  const { data, error } = await readWithRetry(makeQuery);
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(error.message);
  }
  return data || [];
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });

  try {
    const supabase = getSupabaseForPublicRead();
    if (!supabase) {
      return json(500, {
        error:
          "Server misconfigured: set SUPABASE_URL and either SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY (Netlify: Site settings → Environment variables).",
      });
    }

    const { brand = "" } = event.queryStringParameters || {};

    const productsQuery = () => {
      const query = supabase
        .from("products")
        .select("*")
        .eq("is_published", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      return brand ? query.eq("brand", brand) : query;
    };

    // Reads that don't need each other's results run together, to keep the wait short.
    const [{ data: products, error: productsError }, categories, library] = await Promise.all([
      readWithRetry(productsQuery),
      optional(() => supabase.from("product_categories").select("*")),
      optional(() => supabase.from("color_library").select("*")),
    ]);
    if (productsError) return json(500, { error: productsError.message });

    const productIds = (products || []).map((p) => p.id);
    if (!productIds.length) return json(200, { products: [] }, CACHE_HEADERS);
    const bundleProductIds = products.filter((product) => product.is_bundle).map((product) => product.id);

    const [
      { data: images, error: imagesError },
      { data: colors, error: colorsError },
      groups,
      { data: bundleItems, error: bundleItemsError },
    ] = await Promise.all([
      readWithRetry(() => supabase
        .from("product_images")
        .select("*")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })),
      readWithRetry(() => supabase
        .from("product_colors")
        .select("*")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })),
      optional(() => supabase
        .from("product_option_groups")
        .select("*, product_option_values(*)")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true })
        .order("sort_order", { ascending: true, referencedTable: "product_option_values" })),
      bundleProductIds.length
        ? readWithRetry(() => supabase
          .from("product_bundle_items")
          .select("bundle_product_id, qty, component_product:component_product_id (id, name, slug)")
          .in("bundle_product_id", bundleProductIds)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }))
        : { data: [], error: null },
    ]);

    if (imagesError) return json(500, { error: imagesError.message });
    if (colorsError) return json(500, { error: colorsError.message });

    if (bundleItemsError) return json(500, { error: bundleItemsError.message });

    const bundleItemsByProduct = {};
    for (const row of bundleItems || []) {
      if (!row.component_product?.id) continue;
      (bundleItemsByProduct[row.bundle_product_id] ||= []).push({
        productId: row.component_product.id,
        name: row.component_product.name,
        slug: row.component_product.slug || undefined,
        qty: Number(row.qty || 1),
      });
    }

    const imagesByProduct = {};
    for (const img of images || []) (imagesByProduct[img.product_id] ||= []).push(img);

    const colorsByProduct = {};
    for (const color of colors || []) (colorsByProduct[color.product_id] ||= []).push(color);

    const optionsByProduct = {};
    for (const g of groups) {
      const isText = g.display_type === "text";
      const groupValues = isText ? [] : g.product_option_values || [];
      if (!isText && !groupValues.length) continue;
      (optionsByProduct[g.product_id] ||= []).push({
        id: g.id,
        name: g.name,
        displayType: g.display_type,
        isRequired: Boolean(g.is_required),
        ...(isText ? { maxLength: LIMITS.optionText } : {}),
        values: groupValues.map((v) => ({
          id: v.id,
          label: v.label,
          swatchHex: v.swatch_hex || null,
          priceDelta: Number(v.price_delta || 0),
          isAvailable: Boolean(v.is_available),
        })),
      });
    }

    const categoriesById = Object.fromEntries(categories.map((c) => [c.id, c]));
    const outOfStock = new Set(library.filter((c) => c.out_of_stock).map((c) => c.color_id));

    return json(200, {
      products: (products || []).map((p) =>
        mapProduct({ ...p, bundle_items: bundleItemsByProduct[p.id] || [] }, { imagesByProduct, colorsByProduct, optionsByProduct, categoriesById, outOfStock })
      ),
    }, CACHE_HEADERS);
  } catch (err) {
    console.error("products-catalog error:", err);
    return json(500, {
      error: err?.message || "Catalog request failed",
      hint: "Check Netlify function logs and Supabase RLS / table names.",
    });
  }
};
