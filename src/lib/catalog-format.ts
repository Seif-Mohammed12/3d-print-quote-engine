import type { Product, ProductOptionGroup, SelectedOption } from "@/lib/brand-catalog";

export const categoryLabel: Record<string, string> = {
  pforge: "Gaming & Setup",
  printique: "Home & Decor",
};

export const categoryOrder = ["pforge", "printique"] as const;

/** "650 EGP" — whole pounds, thin grouping for thousands. */
export function formatEGP(value: number) {
  const rounded = Math.round(value);
  return `${rounded.toLocaleString("en-US")} EGP`;
}

export function effectivePrice(product: Pick<Product, "basePrice" | "discount">) {
  return product.discount?.enabled && product.discount.price > 0 ? product.discount.price : product.basePrice;
}

export function hasDiscount(product: Pick<Product, "basePrice" | "discount">) {
  return Boolean(product.discount?.enabled && product.discount.price > 0 && product.discount.price < product.basePrice);
}

/**
 * Catalogue number shown on sleeves and rows, e.g. "3DP-007".
 * Derived from the product's position in the published catalogue order.
 */
export function catalogueNo(products: Product[] | undefined, productId: string) {
  const index = (products ?? []).findIndex((p) => p.id === productId);
  return `3DP-${String(index < 0 ? 0 : index + 1).padStart(3, "0")}`;
}

/** Link by slug when the product has one, so shared links stay readable. */
export function productHref(product: Pick<Product, "id" | "slug">) {
  return `/products/${product.slug || product.id}`;
}

/**
 * The photos to show for a chosen colour. Only single-colour products switch: their photos can be
 * tagged with the colour they show. The chosen colour's photos come first, then general (untagged)
 * shots, then the other colours, so every photo can still be looked at.
 */
export function imagesForColor(product: Pick<Product, "images" | "imageColorIds" | "secondaryColors">, colorId: string | undefined) {
  const images = product.images || [];
  const tags = product.imageColorIds;
  if (!colorId || !tags || tags.length !== images.length || product.secondaryColors.length > 0) return images;
  const own = images.filter((_, i) => tags[i] === colorId);
  const general = images.filter((_, i) => !tags[i]);
  const others = images.filter((_, i) => tags[i] && tags[i] !== colorId);
  return [...own, ...general, ...others];
}

/**
 * Says so when the photo isn't known to show the chosen colour, or "". An untagged photo might show
 * it, so the note only says "may".
 */
export function photoColourNote(
  product: Pick<Product, "images" | "imageColorIds" | "primaryColors" | "secondaryColors">,
  image: string | undefined,
  primaryId: string,
  secondaryId = ""
) {
  const chosen = product.primaryColors.find((c) => c.id === primaryId);
  if (!image || !chosen) return "";
  const accent = product.secondaryColors.find((c) => c.id === secondaryId);
  const yours = accent ? `${chosen.name} with a ${accent.name} accent` : chosen.name;
  // Tags only mean something on single-colour products; see imagesForColor.
  const tag = product.secondaryColors.length ? null : product.imageColorIds?.[product.images.indexOf(image)];
  if (tag === primaryId) return "";
  const shown = tag ? product.primaryColors.find((c) => c.id === tag)?.name || "another colour" : "";
  return `${shown ? `Photo shows ${shown}` : "Photo may show another colour"}. Yours will be printed in ${yours}.`;
}

/** Start on the colour the first photo shows, when it is tagged and in stock. */
export function startingColorId(product: Pick<Product, "primaryColors" | "secondaryColors" | "imageColorIds">) {
  const tag = product.secondaryColors.length ? null : product.imageColorIds?.[0];
  const shown = tag && product.primaryColors.find((c) => c.id === tag && !c.outOfStock);
  return shown ? shown.id : firstAvailableColorId(product.primaryColors);
}

export function firstColorHex(product: Pick<Product, "primaryColors">) {
  return product.primaryColors[0]?.hex || "hsl(var(--rule))";
}

/** The product's shelf name: its category, or the legacy label for products not yet moved. */
export function productCategoryLabel(product: Pick<Product, "category" | "brand">) {
  return product.category?.name || categoryLabel[product.brand || ""] || "Product";
}

/** Key used in shop filters and ?category= links. */
export function productCategoryKey(product: Pick<Product, "category" | "brand">) {
  return product.category?.slug || product.brand || "";
}

/**
 * Filters for the shop, in the admin's category order. Only categories with products show.
 * Falls back to the legacy shelves when no product has a category yet.
 */
export function storefrontCategories(products: Array<Pick<Product, "category" | "brand">>) {
  const seen = new Map<string, { key: string; label: string; order: number }>();
  for (const p of products) {
    if (p.category) {
      if (!seen.has(p.category.slug)) seen.set(p.category.slug, { key: p.category.slug, label: p.category.name, order: p.category.sortOrder });
    } else if (p.brand && categoryLabel[p.brand] && !seen.has(p.brand)) {
      seen.set(p.brand, { key: p.brand, label: categoryLabel[p.brand], order: 1000 + categoryOrder.indexOf(p.brand as (typeof categoryOrder)[number]) });
    }
  }
  return [...seen.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
}

export function firstAvailableColorId(colors: Product["primaryColors"]) {
  return (colors.find((c) => !c.outOfStock) || colors[0])?.id || "";
}

/** groupId → chosen valueId, or the typed text ("" for none). Required buttons and swatches start on their first available value.
 * Dropdowns start empty: their other values are hidden, so a preselected one is easy to order by mistake. */
export type OptionSelection = Record<string, string>;

export function defaultOptionSelection(product: Pick<Product, "optionGroups">): OptionSelection {
  const sel: OptionSelection = {};
  for (const g of product.optionGroups || []) {
    sel[g.id] = g.isRequired && g.displayType !== "dropdown" ? g.values.find((v) => v.isAvailable)?.id || "" : "";
  }
  return sel;
}

export function selectedOptions(product: Pick<Product, "optionGroups">, selection: OptionSelection): SelectedOption[] {
  const out: SelectedOption[] = [];
  for (const g of product.optionGroups || []) {
    if (g.displayType === "text") {
      const text = tidyOptionText(selection[g.id]);
      if (text) out.push({ groupId: g.id, groupName: g.name, valueId: "", valueLabel: text, text, priceDelta: 0 });
      continue;
    }
    const v = g.values.find((x) => x.id === selection[g.id]);
    if (v) out.push({ groupId: g.id, groupName: g.name, valueId: v.id, valueLabel: v.label, priceDelta: v.priceDelta });
  }
  return out;
}

/** Required groups still without a choice (or with a value that's become unavailable). */
export function missingRequiredOptions(product: Pick<Product, "optionGroups">, selection: OptionSelection) {
  return (product.optionGroups || []).filter((g) => {
    if (!g.isRequired) return false;
    if (g.displayType === "text") return !tidyOptionText(selection[g.id]);
    const v = g.values.find((x) => x.id === selection[g.id]);
    return !v || !v.isAvailable;
  });
}

function tidyOptionText(value: string | undefined) {
  return (value || "").normalize("NFC").trim().replace(/ {2,}/g, " ");
}

/** What's wrong with typed text, or "". Mirrors checkOptionText in api/_lib/order-pricing.js; the server decides. */
export function optionTextProblem(group: Pick<ProductOptionGroup, "name" | "maxLength">, value: string | undefined) {
  const text = tidyOptionText(value);
  if (!text) return "";
  if (group.maxLength && [...text].length > group.maxLength) return `${group.name} can be at most ${group.maxLength} characters`;
  if (!/^[\p{L}\p{M}\p{N} .'’&-]+$/u.test(text) || !/[\p{L}\p{N}]/u.test(text)) {
    return `${group.name} can only use Arabic or English letters, numbers and spaces`;
  }
  return "";
}

/** Lower case, except names like "AirPods" or "USB". */
function plainCase(name: string) {
  return name.replace(/\b[A-Z][a-z]*\b/g, (word) => word.toLowerCase());
}

/** Why these choices can't go in the cart yet, or "". */
export function optionsBlockedReason(product: Pick<Product, "optionGroups">, selection: OptionSelection) {
  const missing = missingRequiredOptions(product, selection);
  if (missing.length) {
    const names = (text: boolean) => missing.filter((g) => (g.displayType === "text") === text).map((g) => plainCase(g.name)).join(" and ");
    const parts = [names(false) && `choose ${names(false)}`, names(true) && `enter ${names(true)}`].filter(Boolean).join(" and ");
    return parts.charAt(0).toUpperCase() + parts.slice(1);
  }
  for (const g of product.optionGroups || []) {
    const problem = g.displayType === "text" ? optionTextProblem(g, selection[g.id]) : "";
    if (problem) return problem;
  }
  return "";
}

/** One option choice as checkout sends it. */
export function optionForOrder(o: SelectedOption) {
  return o.text !== undefined ? { groupId: o.groupId, text: o.text } : { groupId: o.groupId, valueId: o.valueId };
}

/** Unit price with option adjustments. Mirrors api/_lib/order-pricing.js; the server decides. */
export function priceWithOptions(product: Pick<Product, "basePrice" | "discount">, options: Array<{ priceDelta: number }>) {
  const total = effectivePrice(product) + options.reduce((s, o) => s + Number(o.priceDelta || 0), 0);
  return Math.max(0, Math.round(total * 100) / 100);
}

/** Photos for the current colour and option choices: photos of chosen option values first. */
export function imagesForSelection(
  product: Pick<Product, "images" | "imageColorIds" | "imageOptionValueIds" | "secondaryColors">,
  colorId: string | undefined,
  valueIds: string[]
) {
  const byColour = imagesForColor(product, colorId);
  const tags = product.imageOptionValueIds;
  if (!valueIds.length || !tags || tags.length !== product.images.length) return byColour;
  const chosen = new Set(valueIds);
  const own = product.images.filter((_, i) => tags[i] && chosen.has(tags[i] as string));
  if (!own.length) return byColour;
  return [...own, ...byColour.filter((src) => !own.includes(src))];
}

/** Re-read saved option choices against the live product so prices and labels are current. */
export function liveOptions(product: Pick<Product, "optionGroups">, saved: SelectedOption[] | undefined): SelectedOption[] {
  const selection: OptionSelection = {};
  for (const o of saved || []) selection[o.groupId] = o.text ?? o.valueId;
  return selectedOptions(product, selection);
}
