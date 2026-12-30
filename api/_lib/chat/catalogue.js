import { createClient } from "@supabase/supabase-js";
import { effectiveUnitPrice } from "../order-pricing.js";
import { CATALOGUE_TTL_MS } from "./config.js";
import { preOrderFor } from "../../../shared/pre-order.js";
import { PRODUCT_DETAILS } from "./product-details.js";

// Every column is named on purpose. Never use "*" here: new columns (costs, notes) must not
// reach the AI provider just because someone added them to the table.
const PRODUCT_COLUMNS = `
  id, slug, name, short, description, base_price, discount_enabled, discount_price,
  in_stock, is_published, is_bundle, sort_order,
  category:product_categories ( name ),
  images:product_images ( image_url, sort_order ),
  colours:product_colors ( color_id, role, name, sort_order ),
  options:product_option_groups ( name, sort_order, values:product_option_values ( label, price_delta, is_available, sort_order ) ),
  bundle:product_bundle_items!bundle_product_id ( qty, sort_order, item:products!component_product_id ( name, is_published ) )
`;

const bySortOrder = (a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0);

/** Splits a database row into what the AI may read and what the product card shows. */
export function toCatalogueEntry(row, outOfStockColours = new Set()) {
  const price = effectiveUnitPrice(row);
  const colours = (role) =>
    (row.colours || [])
      .filter((c) => c.role === role && !outOfStockColours.has(c.color_id))
      .sort(bySortOrder)
      .map((c) => c.name);

  const forPrompt = {
    slug: row.slug,
    name: row.name,
    category: row.category?.name || undefined,
    // Whole pounds, the way the shop shows prices.
    priceEGP: Math.round(price),
    inStock: Boolean(row.in_stock),
    summary: row.short || undefined,
    description: row.description || undefined,
    preOrder: preOrderFor(row.slug)
      ? "This is a pre-order: the usual 48 hours does not apply. The studio confirms the timing after the order."
      : undefined,
    sizeAndFit: PRODUCT_DETAILS[row.slug],
    colours: colours("primary"),
  };
  const accents = colours("secondary");
  if (accents.length) forPrompt.accentColours = accents;

  const options = (row.options || [])
    .slice()
    .sort(bySortOrder)
    .map((g) => ({
      name: g.name,
      choices: (g.values || [])
        .filter((v) => v.is_available)
        .sort(bySortOrder)
        .map((v) => (Number(v.price_delta) ? { label: v.label, addsEGP: Number(v.price_delta) } : { label: v.label })),
    }))
    .filter((g) => g.choices.length);
  if (options.length) forPrompt.options = options;

  if (row.is_bundle) {
    forPrompt.bundleContains = (row.bundle || [])
      .filter((b) => b.item?.is_published)
      .sort(bySortOrder)
      .map((b) => `${Number(b.qty || 1)} × ${b.item.name}`);
  }

  const image = (row.images || []).slice().sort(bySortOrder)[0]?.image_url || null;
  return { forPrompt, card: { slug: row.slug, name: row.name, price, image } };
}

export async function fetchCatalogue(settings, client) {
  // The public key, so Row Level Security applies here exactly as it does to any visitor.
  const db =
    client || createClient(settings.supabaseUrl, settings.anonKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const [products, library] = await Promise.all([
    db.from("products").select(PRODUCT_COLUMNS).eq("is_published", true).order("sort_order", { ascending: true }),
    db.from("color_library").select("color_id, out_of_stock"),
  ]);
  const error = products.error || library.error;
  if (error) throw Object.assign(new Error("Catalogue read failed"), { code: error.code || "CATALOGUE" });

  const outOfStock = new Set((library.data || []).filter((c) => c.out_of_stock).map((c) => c.color_id));
  // Checked again here, so a draft stays out even if the database rules are ever loosened.
  return (products.data || [])
    .filter((row) => row.is_published === true && row.slug && Number.isFinite(effectiveUnitPrice(row)))
    .map((row) => toCatalogueEntry(row, outOfStock));
}

let cached = null;

export async function getCatalogue(settings, { client, now = Date.now() } = {}) {
  if (cached && now - cached.at < CATALOGUE_TTL_MS) return cached.entries;
  const entries = await fetchCatalogue(settings, client);
  cached = { at: now, entries };
  return entries;
}

export function clearCatalogueCache() {
  cached = null;
}

/** Keeps only slugs that are published products, without repeats, in the order given. */
export function cardsForSlugs(slugs, entries, max = 3) {
  const bySlug = new Map(entries.map((e) => [e.card.slug, e.card]));
  const cards = [];
  for (const slug of new Set(Array.isArray(slugs) ? slugs : [])) {
    const card = bySlug.get(slug);
    if (card) cards.push(card);
    if (cards.length === max) break;
  }
  return cards;
}
