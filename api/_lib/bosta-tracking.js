// What Bosta's delivery updates mean for an order. Bosta calls /api/bosta-webhook on every change.
// https://docs.bosta.co/docs/how-to/get-delivery-status-via-webhook
import crypto from "node:crypto";

export const MIN_SECRET_LENGTH = 24;

/** Bosta's state numbers, as the admin reads them. */
const LABELS = {
  10: "Waiting for Bosta to pick it up",
  20: "Courier assigned",
  21: "Picked up from you",
  24: "At Bosta's warehouse",
  30: "Moving between Bosta's hubs",
  41: "Out for delivery",
  45: "Delivered",
  46: "Returned to you",
  47: "Delivery problem",
  48: "Ended by Bosta",
  49: "Cancelled in Bosta",
  100: "Lost",
  101: "Damaged",
  102: "Bosta is investigating",
  103: "Waiting for you to act in Bosta",
  105: "On hold",
};
export const RETURNING = "It's on its way back to you.";
const RETURNED = "It came back to you.";
/** States that need the studio, whatever the parcel was doing. */
const TROUBLE = [46, 47, 48, 49, 100, 101, 102, 103, 105];
/** Bosta has the parcel. Later ones count too, in case the first message was missed. */
const WITH_BOSTA = [21, 24, 30, 41];
const DELIVERED = 45;

export const stateLabel = (state) => LABELS[state] || (state == null ? null : `Bosta status ${state}`);

/** True when the header holds our secret. Compares without revealing how much of it was right. */
export function isFromBosta(headers, secret) {
  const digest = (v) => crypto.createHash("sha256").update(v).digest();
  const sent = String(headers?.authorization || headers?.Authorization || "").trim();
  return secret.length >= MIN_SECRET_LENGTH && crypto.timingSafeEqual(digest(sent), digest(secret));
}

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const whole = (v) => (v !== null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < 1e6 ? Number(v) : null);

/** The parts of an update we use, or null when it isn't one. */
export function readUpdate(body, now = Date.now()) {
  const tracking = clean(body.trackingNumber, 40);
  const state = whole(body.state);
  if (!/^\w{4,30}$/.test(tracking) || state == null) return null;
  const sent = Number(body.timeStamp);
  return {
    tracking,
    id: clean(body._id, 60) || null,
    reference: clean(body.businessReference, 60) || null,
    state,
    // A time in the future would make every later update look old.
    at: new Date(Number.isFinite(sent) && sent > 0 ? Math.min(sent, now) : now).toISOString(),
    // "SEND" is a parcel going to a customer. The same state means the opposite on its way back.
    returning: Boolean(body.type) && body.type !== "SEND",
    reason: clean(body.exceptionReason, 300) || null,
    code: whole(body.exceptionCode),
    tries: whole(body.numberOfAttempts),
  };
}

/** The change to the order_shipments row. */
export function shipmentPatch(update) {
  const patch = { bosta_state: update.state, bosta_state_at: update.at, updated_at: new Date().toISOString() };
  if (update.tries != null) patch.attempts_made = update.tries;
  if (update.returning) return { ...patch, problem_code: null, problem_reason: [update.state === 46 ? RETURNED : RETURNING, update.reason].filter(Boolean).join(" ") };
  if (TROUBLE.includes(update.state)) return { ...patch, problem_code: update.code, problem_reason: update.reason || LABELS[update.state] };
  // A failed try is still a problem while the parcel waits in a warehouse. Going out again clears it.
  if (update.state === 41 || update.state === DELIVERED) return { ...patch, problem_code: null, problem_reason: null };
  return patch;
}

/** The order's new status and the statuses it may move from, or null. A cancelled order never moves. */
export function orderMove({ state, returning }) {
  if (returning) return null;
  if (WITH_BOSTA.includes(state)) return { to: "shipped", from: ["confirmed", "processing"] };
  if (state === DELIVERED) return { to: "completed", from: ["confirmed", "processing", "shipped"] };
  return null;
}

/** What a customer is told: one word for the page to turn into a sentence, or null. */
export function customerStage(row) {
  const { bosta_state: state, problem_reason: problem } = row;
  if (String(problem || "").startsWith(RETURNING)) return "contact";
  if (state === 47) return "retry";
  if (TROUBLE.includes(state)) return "contact";
  if (state === DELIVERED) return "delivered";
  if (state === 41) return "out";
  return WITH_BOSTA.includes(state) ? "moving" : null;
}

/**
 * Saves one update. Bosta may send it twice or out of order: an older one changes nothing, and the
 * same one again is safe, which matters when the first try failed half way.
 */
export async function applyUpdate(db, update) {
  const run = async (query) => {
    const { data, error } = await query.select("order_id").maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  };
  const table = () => db.from("order_shipments");
  const newer = `bosta_state_at.is.null,bosta_state_at.lte.${update.at}`;
  let row = await run(table().update(shipmentPatch(update)).eq("tracking_number", update.tracking).eq("state", "booked").or(newer));
  if (!row && update.reference) {
    // We never heard the answer to this booking. This update proves it exists.
    row = await run(
      table()
        .update({ ...shipmentPatch(update), state: "booked", tracking_number: update.tracking, bosta_id: update.id, booked_at: update.at, last_error: null })
        .eq("reference", update.reference)
        .in("state", ["booking", "unsure"])
    );
  }
  if (!row) return "ignored";

  const move = orderMove(update);
  if (move) {
    const { error } = await db.from("orders").update({ status: move.to }).eq("id", row.order_id).in("status", move.from);
    if (error) throw new Error(error.message);
  }
  return "saved";
}
