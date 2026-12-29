// A guest looks up one order with its number and the email used at checkout. POST, so neither
// ends up in an address or a server log.
import { json } from "./_lib/http.js";
import { parseJsonBody } from "./_lib/schema.js";
import { getSupabaseAdmin } from "./_lib/supabase-admin.js";
import { lookupAllowed, normalizeEmail, normalizeOrderCode, publicOrder, sameEmail } from "./_lib/order-tracking.js";

/** One answer for an unknown number and for a wrong email, so nobody can test which orders exist. */
const NOT_FOUND = {
  code: "NOT_FOUND",
  error: "We couldn't find an order with that number and email. Check both, they're in your order email.",
};
const UNAVAILABLE = { code: "UNAVAILABLE", error: "Order tracking isn't working right now. Message us on WhatsApp and we'll check your order." };

export async function trackOrder(event, { db, secret }) {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  const { value: body, response } = parseJsonBody(event, 2048);
  if (response) return response;
  const email = normalizeEmail(body.email);
  if (!email) return json(400, { code: "BAD_EMAIL", error: "Enter the email you used for the order." });
  const code = normalizeOrderCode(body.orderCode);
  if (!code) return json(400, { code: "BAD_CODE", error: "Enter the whole order number. It looks like PO-20261229-AB3D." });

  try {
    if (!db) throw new Error("Supabase env vars are missing");
    if (!(await lookupAllowed({ db, headers: event.headers, email, secret }))) {
      return json(429, { code: "RATE_LIMITED", error: "Too many tries. Wait 15 minutes, or message us on WhatsApp." });
    }

    const { data: order, error } = await db
      .from("orders")
      .select("id, order_code, order_type, status, created_at, customer_email, shipping, payment, totals")
      .eq("order_code", code)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sameEmail(order?.customer_email, email) || !order) return json(404, NOT_FOUND);

    const [items, history, shipment] = await Promise.all([
      db.from("order_items").select("name, qty, item_data").eq("order_id", order.id).order("created_at", { ascending: true }),
      db.from("order_status_history").select("new_status, created_at").eq("order_id", order.id).order("created_at", { ascending: true }),
      order.shipping?.method === "bosta"
        ? db.from("order_shipments").select("tracking_number, bosta_state, problem_reason").eq("order_id", order.id).eq("state", "booked").maybeSingle()
        : null,
    ]);
    if (items.error || history.error) throw new Error((items.error || history.error).message);
    // The parcel is extra: without it the customer still sees the order.
    if (shipment?.error) console.error("orders-track: no parcel", shipment.error.code);
    return json(200, { order: publicOrder(order, items.data || [], history.data || [], shipment?.data) });
  } catch (err) {
    console.error("orders-track failed:", err?.message);
    return json(503, UNAVAILABLE);
  }
}

export const handler = (event) => trackOrder(event, { db: getSupabaseAdmin(), secret: process.env.SUPABASE_SERVICE_ROLE_KEY });
