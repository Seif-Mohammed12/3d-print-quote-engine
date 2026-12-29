// Delivery prices, and how the website and the emails word the delivery cost.
// Bosta delivers every order. Older ones are saved as "aramex", with no cost in their total; they read as Bosta too.

/**
 * What a customer pays for one order, in EGP. From Bosta's list price for a small or medium parcel
 * on 2026-12-29 (102, 108, 116 and 147 before VAT), plus 14% VAT, rounded up to the next 5 or 10.
 * To change a price, change it here: checkout, the server, the assistant and the pages all follow.
 * Bosta's documents put Beheira with Alexandria, but its live list puts it with the Delta, as here.
 */
export const DELIVERY_GROUPS = [
  { price: 120, governorates: ["Cairo", "Giza"] },
  { price: 125, governorates: ["Alexandria"] },
  {
    price: 135,
    governorates: [
      "Beheira", "Dakahlia", "Damietta", "Gharbia", "Ismailia", "Kafr El Sheikh", "Monufia", "Port Said", "Qalyubia", "Sharqia", "Suez",
    ],
  },
  { price: 170, governorates: ["Aswan", "Asyut", "Beni Suef", "Faiyum", "Luxor", "Matrouh", "Minya", "Qena", "Red Sea", "Sohag"] },
];

/** Bosta delivers to these, but its public price list doesn't say for how much. */
export const PRICE_ON_REQUEST = ["New Valley", "North Coast", "South Sinai"];

const prices = DELIVERY_GROUPS.map((g) => g.price);
export const DELIVERY_PRICE_RANGE = `${Math.min(...prices)} to ${Math.max(...prices)} EGP`;

/**
 * Said wherever a customer agrees to a delivery price. The prices cover Bosta's small and medium
 * parcels, up to a 40 x 35 cm bag; its bulky prices start above 50 x 100 cm, and 20 kg is its limit.
 */
export const DELIVERY_PRICE_NOTE =
  "Delivery can cost more for some orders, depending on their weight and size. If yours does, we'll contact you with the new price before we ship.";

/** The price for a governorate, or null when the studio has to confirm it. */
export function deliveryPrice(governorate) {
  return DELIVERY_GROUPS.find((g) => g.governorates.includes(governorate))?.price ?? null;
}

/** The courier's name, or "" for pickup and anything else. */
export function courierName(method) {
  return method === "bosta" || method === "aramex" ? "Bosta" : "";
}

/** "Pickup" or "Bosta". */
export function deliveryLabel(method) {
  return method === "pickup" ? "Pickup" : courierName(method);
}

/** Words for an order with no delivery cost in its total, or "" when there is a cost to show. */
export function deliveryCostNote(method, cost) {
  if (Number(cost) > 0) return "";
  if (method === "pickup") return "Free (pickup)";
  if (courierName(method)) return "Not included yet";
  return "";
}

/** The label beside an order's total. */
export function totalLabel(method, cost) {
  return courierName(method) && !(Number(cost) > 0) ? "Total before delivery" : "Total";
}

/** When the rest of the money is due, and whether delivery is in it. `money` formats an amount. */
export function restDue({ balance, method, cost, money = (n) => `${n} EGP` }) {
  if (method === "pickup") return `The other ${money(balance)} is due at pickup.`;
  if (Number(cost) > 0) return `The other ${money(balance)}, which includes ${money(Number(cost))} for delivery, is due before we ship.`;
  return `The other ${money(balance)}, plus delivery, is due before we ship.`;
}
