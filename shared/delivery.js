// How the website and the emails word the delivery cost, until delivery prices are set.

/** Words for an order with no delivery cost in its total, or "" when there is a cost to show. */
export function deliveryCostNote(method, cost) {
  if (Number(cost) > 0) return "";
  if (method === "pickup") return "Free (pickup)";
  if (method === "aramex") return "Not included yet";
  return "";
}

/** The label beside an order's total. */
export function totalLabel(method, cost) {
  return method === "aramex" && !(Number(cost) > 0) ? "Total before delivery" : "Total";
}
