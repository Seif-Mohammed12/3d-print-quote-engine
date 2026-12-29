// How product orders are paid. Used by both the website and the server, so the amount a customer
// sees at checkout is the amount the server records.

export const DEPOSIT_PERCENT = 50;

/** Shown in capitals wherever a customer agrees to or pays the deposit. */
export const NON_REFUNDABLE = "NON-REFUNDABLE";

/** The ways to pay, for the deposit and the rest. No cash. */
export const PAYMENT_METHODS = [
  { id: "instapay", label: "InstaPay" },
  { id: "telda", label: "Telda" },
  { id: "wallet", label: "Mobile wallet" },
];

export const PAYMENT_CHOICES = "InstaPay, Telda or mobile wallet";

/** A method's name; orders from before deposits may say cash. */
export function paymentMethodLabel(method) {
  if (method === "cod") return "Cash on delivery";
  return PAYMENT_METHODS.find((m) => m.id === method)?.label || (method ? String(method) : "");
}

/** The name as it reads inside a sentence: "by InstaPay", "by mobile wallet". */
export function paymentMethodInText(method) {
  return method === "wallet" ? "mobile wallet" : paymentMethodLabel(method);
}

/** The deposit on the products in whole pounds, and what is left to pay, which includes delivery. */
export function depositFor(products, delivery = 0) {
  const full = Number(products);
  if (!Number.isFinite(full) || full <= 0) return { percent: DEPOSIT_PERCENT, amount: 0, balance: 0 };
  const amount = Math.min(full, Math.ceil((full * DEPOSIT_PERCENT) / 100));
  return { percent: DEPOSIT_PERCENT, amount, balance: Math.round((full - amount + (Number(delivery) || 0)) * 100) / 100 };
}

/** The WhatsApp message the customer sends with their screenshot, or to get the payment details. */
export function depositMessage({ orderCode, amount, method, hasDetails }) {
  const label = paymentMethodInText(method);
  return hasDetails
    ? `Hi, I paid the ${amount} EGP deposit for order ${orderCode} by ${label}. Here is the screenshot:`
    : `Hi, I placed order ${orderCode}. Please send me the ${label} details for the ${amount} EGP deposit.`;
}
