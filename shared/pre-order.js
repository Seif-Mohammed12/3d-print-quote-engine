// Products sold as pre-orders, by slug. Their buttons say Pre-order, and the shop's "about 48 hours"
// is replaced by `timing` everywhere. When a product is ready to ship normally, delete its entry.
export const PANELS_SLUG = "ps5-sunset-panels";

export const PRE_ORDERS = {
  [PANELS_SLUG]: {
    timing: "We confirm the timing after your order.",
    // Said under the pictures until there are photos of the real thing.
    pictures: "The pictures are 3D renders. The finished panels may look a little different.",
  },
};

/** The pre-order details for a product, or null when it is sold normally. */
export function preOrderFor(slug) {
  return Object.hasOwn(PRE_ORDERS, slug ?? "") ? PRE_ORDERS[slug] : null;
}
