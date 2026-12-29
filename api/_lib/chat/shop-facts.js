// What the assistant may say about the shop, besides the catalogue. Each fact comes from a page
// of the site, or from the owner where marked; if that changes, change it here too. Anything
// missing from this list the assistant answers with "not sure" and an offer of WhatsApp.
export const SHOP_FACTS = [
  // src/pages/About.tsx, src/pages/Contact.tsx
  "3D Print It is a 3D printing studio in New Cairo, Egypt, started in 2021.",
  "Products are printed to order in the colours the customer picks.",
  // src/pages/Home.tsx, src/pages/ProductDetail.tsx, src/pages/ProductCheckout.tsx
  "Printing usually takes about 48 hours. Delivery time is extra. The studio confirms the timing after the order.",
  "Delivery is by Aramex. The delivery cost is confirmed after the order; there is no fixed price to quote. Which cities and areas are covered is not listed.",
  "Pickup in New Cairo is free, by arrangement.",
  "Payment is cash on delivery or InstaPay. InstaPay details are sent after the order. There is no online card payment.",
  "Customers order on the website: open the product page, choose a colour, add to cart and check out. No account is needed.",
  // src/pages/Services.tsx
  "Materials offered: PLA and PETG. PLA suits desk gear, decor and display pieces. PETG is tougher and handles heat and impact better. ABS, TPU and resin are not offered.",
  // From the owner, 2026-12-29
  "Everything is printed in PLA unless the customer asks for PETG.",
  "The largest single print is 220 x 220 x 250 mm (22 x 22 x 25 cm). For anything bigger, the customer should ask the studio on WhatsApp.",
  "Custom prints need a 50% deposit upfront, because each piece is made to order for that customer. How to pay it is arranged with the studio on WhatsApp.",
  "Custom prints can start from an STL file, a sketch, a photo or measurements. The studio can help with the design.",
  "Bulk orders for events, shops, teams and giveaways are possible; the studio quotes them.",
  "Customers who already have an STL file can also upload it on the website's /quote page and see a price there.",
  // src/pages/RefundPolicy.tsx
  "The refund policy is on the website's /refund-policy page. The studio answers refund and return questions on WhatsApp.",
  "Visible fine layer lines are a normal part of this kind of 3D printing, and the studio's designs use them as texture.",
  // src/pages/Contact.tsx
  "WhatsApp is the fastest way to reach the studio.",
  "Order status, changes and cancellations: signed-in customers can see their orders on the website's /orders page; otherwise the studio helps on WhatsApp.",
];
