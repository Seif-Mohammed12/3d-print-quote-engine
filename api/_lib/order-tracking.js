// What a guest can see about an order with its number and email. The order's row also holds the
// name, phone, address and notes: only the fields named here may ever leave the server.
import crypto from "node:crypto";
import { hashVisitor, visitorIp } from "./chat/rate-limit.js";
import { customerStage } from "./bosta-tracking.js";
import { isValidEmail } from "./order-pricing.js";

export const LOOKUP_WINDOW_SECONDS = 15 * 60;
/** Generous, because customers on one mobile network can share an IP address. */
export const LOOKUPS_PER_VISITOR = 20;
export const LOOKUPS_PER_EMAIL = 20;

const CODE_RE = /^(PO|QR)-\d{8}-[A-Z0-9]{4,12}$/;

/** Accepts the number as people type it: lower case, stray spaces, a leading "#", long dashes. */
export function normalizeOrderCode(value) {
  if (typeof value !== "string" || value.length > 60) return null;
  const code = value.replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\s#]/g, "").toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

export function normalizeEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return isValidEmail(email) ? email : null;
}

/** Compares without revealing through timing how much of the email was right. */
export function sameEmail(a, b) {
  const digest = (v) => crypto.createHash("sha256").update(String(v || "").trim().toLowerCase()).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

/** Throws when the check can't be made, so a broken limiter never means unlimited guesses. */
export async function lookupAllowed({ db, headers, email, secret }) {
  if (!secret) throw new Error("no secret for the lookup limit");
  const salt = `order-lookup:${secret}`;
  const { data, error } = await db.rpc("order_lookup_hit", {
    p_visitor_hash: hashVisitor(`ip:${visitorIp(headers)}`, salt),
    p_email_hash: hashVisitor(`email:${email}`, salt),
    p_visitor_limit: LOOKUPS_PER_VISITOR,
    p_email_limit: LOOKUPS_PER_EMAIL,
    p_window_seconds: LOOKUP_WINDOW_SECONDS,
  });
  if (error || typeof data !== "boolean") throw new Error(`lookup limit failed: ${error?.code || "no answer"}`);
  return data;
}

const amount = (value) => (value == null || !Number.isFinite(Number(value)) ? null : Number(value));
const text = (value) => (typeof value === "string" && value ? value : null);

export function publicOrder(order, items, history, shipment = null) {
  const isQuote = order.order_type === "quote";
  const method = ["pickup", "bosta", "aramex"].includes(order.shipping?.method) ? order.shipping.method : null;
  // The first time the order reached each status.
  const reached = {};
  for (const h of history) reached[h.new_status] ||= h.created_at;
  const deposit = order.payment?.deposit;
  return {
    code: order.order_code,
    type: isQuote ? "quote" : "product",
    status: order.status,
    placedAt: order.created_at,
    reached,
    items: items.map((item) => ({
      name: item.name,
      qty: Number(item.qty || 1),
      primaryColor: text(item.item_data?.primaryColor),
      secondaryColor: text(item.item_data?.secondaryColor),
    })),
    delivery: method,
    // Why a delivery failed stays with the studio: the customer is told to get in touch.
    parcel: shipment?.tracking_number && order.status !== "cancelled" ? { trackingNumber: shipment.tracking_number, stage: customerStage(shipment) } : null,
    paymentMethod: text(order.payment?.method),
    // A quote's figures are the customer's own estimate, not an agreed price.
    total: isQuote ? null : amount(order.totals?.total),
    shipping: isQuote ? null : amount(order.totals?.shipping),
    deposit: !isQuote && deposit?.amount ? { amount: amount(deposit.amount), balance: amount(deposit.balance) } : null,
  };
}
