// Product photos are stored as uploaded, some over 1.5 MB. Netlify's image service makes smaller
// copies on request, as WebP: a PNG photo shrunk as a PNG can end up bigger. The originals never change.
// The allowed address is also listed in netlify.toml under [images].

const OUR_PHOTOS = /^https:\/\/yabagxxvhxwxciatiiud\.supabase\.co\/storage\/v1\/object\/public\/product-images\//;
const WIDTHS = [200, 480, 800, 1200, 1600];

/** The service only exists on the live site. MODE, not PROD: a stray NODE_ENV setting turns PROD off. */
const available = import.meta.env.MODE === "production";

/** The address of a copy `width` pixels wide, or the photo itself when it can't be resized. */
export function resizedPhoto(src: string, width: number, enabled = available): string {
  if (!enabled || !OUR_PHOTOS.test(src)) return src;
  return `/.netlify/images?url=${encodeURIComponent(src)}&w=${width}&fm=webp`;
}

/** A `srcset` of the widths we use, or undefined when the photo can't be resized. */
export function photoSrcSet(src: string, enabled = available): string | undefined {
  if (!enabled || !OUR_PHOTOS.test(src)) return undefined;
  return WIDTHS.map((w) => `${resizedPhoto(src, w, enabled)} ${w}w`).join(", ");
}
