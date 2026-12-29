// What the assistant knows about sizes and fit, by slug. The facts live in shared/product-sizes.js,
// which the product pages also use. A product that isn't listed has no known size.
import { PRODUCT_SIZES } from "../../../shared/product-sizes.js";

export const PRODUCT_DETAILS = Object.fromEntries(
  Object.entries(PRODUCT_SIZES).map(([slug, size]) => [slug, [size.text, size.note, size.unconfirmed].filter(Boolean).join(" ")])
);
