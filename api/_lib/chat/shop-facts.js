import { DELIVERY_GROUPS, DELIVERY_PRICE_NOTE, PRICE_ON_REQUEST } from "../../../shared/delivery.js";

// What the assistant may say about the shop, besides the catalogue. Each fact comes from a page
// of the site, or from the owner where marked; if that changes, change it here too. Anything
// missing from this list the assistant answers with "not sure" and an offer of WhatsApp.
export const SHOP_FACTS = [
  // src/pages/About.tsx, src/pages/Contact.tsx
  "3D Print It is a 3D printing studio in New Cairo, Egypt, started in 2021.",
  "Products are printed to order in the colours the customer picks.",
  // src/pages/Home.tsx, src/pages/ProductDetail.tsx, src/pages/ProductCheckout.tsx
  "Printing usually takes about 48 hours. Delivery time is extra. The studio confirms the timing after the order.",
  `Delivery is by Bosta. The price is per order and depends on the governorate: ${DELIVERY_GROUPS.map((g) => `${g.governorates.join(", ")}: ${g.price} EGP`).join("; ")}. For ${PRICE_ON_REQUEST.join(", ")}, the studio confirms the price after the order. Bosta does not deliver to North Sinai, or to some places in other governorates. Checkout lists the areas it reaches.`,
  `What the website tells customers about delivery prices: ${DELIVERY_PRICE_NOTE}`,
  "The deposit is 50% of the products, without delivery. Delivery is paid with the rest.",
  "Pickup in New Cairo is free, by arrangement.",
  "Customers order on the website: open the product page, choose a colour, add to cart and check out. No account is needed.",
  // src/pages/Services.tsx
  "Materials offered: PLA and PETG. PLA suits desk gear, decor and display pieces. PETG is tougher and handles heat and impact better. ABS, TPU and resin are not offered.",
  // From the owner, 2026-12-29
  "Everything is printed in PLA unless the customer asks for PETG.",
  "The largest single print is 220 x 220 x 250 mm (22 x 22 x 25 cm). For anything bigger, the customer should ask the studio on WhatsApp.",
  "Every order, from the shop or custom, needs a 50% deposit upfront, because each piece is made to order for that customer. The studio confirms and prints the order only after the deposit arrives.",
  "The deposit is NON-REFUNDABLE, also when the customer cancels. The one exception: if the studio cancels the order, for example because it cannot make it, the deposit is refunded in full. If an item arrives defective, the customer should contact the studio within 7 days of delivery.",
  "Payment is by InstaPay, Telda or mobile wallet. Cash, cash on delivery and online card payment are not accepted.",
  "For shop orders, the payment details appear after the customer places the order. They pay the deposit, then send the screenshot with the order number on WhatsApp. Orders without a deposit after 48 hours may be cancelled. For custom prints, the studio arranges the deposit on WhatsApp.",
  "The rest, with the delivery cost, is paid before the studio ships the order, or when the customer picks it up.",
  "Custom prints can start from an STL file, a sketch, a photo or measurements. The studio can help with the design.",
  "Bulk orders for events, shops, teams and giveaways are possible; the studio quotes them.",
  "Customers who already have an STL file can also upload it on the website's /quote page and see a price there.",
  // src/pages/RefundPolicy.tsx
  "The refund policy is on the website's /refund-policy page. The studio answers refund and return questions on WhatsApp.",
  "Visible fine layer lines are a normal part of this kind of 3D printing, and the studio's designs use them as texture.",
  // src/pages/Contact.tsx
  "WhatsApp is the fastest way to reach the studio.",
  "Order status: anyone can check an order on the website's /track-order page with the order number and the email used for it. Changes and cancellations: signed-in customers can see their orders on the website's /orders page, and can cancel there until the order is confirmed. For anything else, the studio helps on WhatsApp.",
];
