// Sizes and fit for published products, by slug. Product pages show `text`; the assistant reads
// `text` and `note`. Measured from the 3D models on 2026-12-29 and rounded, so it says "about".
// If a product is printed at another size, change it here. `unconfirmed` text is for the assistant
// only: the product page shows no size until the owner confirms it.
export const PRODUCT_SIZES = {
  // Fit from the owner, 2026-12-30.
  "ps5-sunset-panels": {
    text: "For the PS5 Slim, disc and digital. The original PS5, the PS5 Pro and the full set are coming soon.",
    note: "Two panels, top and bottom, for the left side only. There is no price or date yet for what is coming soon.",
  },
  "nami-stand": {
    text: "About 17 cm tall, 8 cm wide and 11.5 cm deep. For phones. Has a channel at the back for a charging cable.",
    note: "Not confirmed for tablets.",
  },
  "onami-stand": { text: "About 25 cm tall, 7 cm wide and 12.5 cm deep. For over-ear headphones and headsets." },
  "lumo-stand": { text: "About 22.5 cm tall, on a round base about 12.5 cm across. For over-ear headphones and headsets." },
  "arcdock-duo": {
    text: "About 21 x 13.5 x 6.5 cm overall. Shaped around Apple's own MagSafe charger and Apple Watch charger; chargers from other brands may not fit. Tell us in the order notes whether your MagSafe charger is the 15W or the 25W one.",
  },
  "reel-cable-winder": { text: "About 7.5 cm across and 3 cm thick.", note: "The longest cable it takes is not confirmed." },
  "wave-device-stand": {
    text: "The two-slot version is about 12.5 cm long, 10.5 cm wide and 7.5 cm tall. Slots can be about 1.5 to 2.5 cm wide. Measure your device's thickness with its case on, allow 1 to 2 mm extra, and confirm the slot width with us on WhatsApp.",
  },
  "apple-watch-charging-stand": {
    text: "About 8.5 cm tall, 10.5 cm long and 4.5 cm wide. Fits Apple's own round watch charger, 27.75 mm across; others may not fit. It is light, so a piece of clear tape underneath keeps it steady.",
  },
  "airpods-charging-dock": {
    text: "About 7.5 x 3.5 x 3.5 cm. Only for the AirPods models and charger thicknesses in its options. The thickness is that of the round Apple Watch charger, front to back.",
  },
  "ribbed-pencil-cup": { text: "About 8 cm tall and 9 cm across." },
  "apple-watch-travel-charger-holder": {
    text: "About 5 cm across and 3 cm tall. The charger's cable winds up inside when you twist the top. Tell us in the order notes whether your charger's plug is USB-C or USB-A. Braided cables wind more smoothly than the older rubbery ones.",
  },
  "sofa-armrest-tray": {
    unconfirmed:
      "Its length is not confirmed. The size to choose is the width of the sofa's armrest, so the customer should measure that. Use a coaster under hot drinks, because heat can bend PLA.",
  },
  // Wall mounting and the included tube are from the owner. The size is an estimate: the exact model was not found.
  "ribbed-propagation-vase": {
    unconfirmed:
      "Mounts on the wall and holds the cutting in a glass tube; it is not a desk vase. Roughly 8 cm wide and 17 cm tall, which is an estimate. The glass tube is included.",
  },
  "self-locking-towel-hooks-2-pack": {
    text: "Each hook is about 3 cm wide, 6.5 cm tall and 3 cm deep. Holds most ordinary towels; very thick ones may not fit.",
  },
  "remote-control-holder": { text: "About 10 cm tall and 10 cm deep. The 2-slot one is about 6 cm wide and the 4-slot one about 12 cm wide." },
  "toothbrush-toothpaste-holder": { text: "About 8.5 cm tall and 6.5 cm across." },
  "cable-organisers-2-pack": {
    text: "Each is about 2 cm deep. Length: 4 cables 7 cm, 6 cables 9 cm, 8 cables 11 cm, 10 cables 13 cm. Fixed to a wall or under a desk with two screws; the holes are 4 mm.",
  },
};

/** What the product page shows, or "" when the size is unknown or unconfirmed. */
export function sizeForCustomers(slug) {
  return PRODUCT_SIZES[slug]?.text || "";
}
