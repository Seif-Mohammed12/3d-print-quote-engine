import { json } from "./_lib/http.js";
import { getSupabaseAdmin } from "./_lib/supabase-admin.js";
import { requireAdmin } from "./_lib/admin-auth.js";
import { parseJsonBody } from "./_lib/schema.js";
import { isUuid } from "./_lib/order-pricing.js";
import * as bosta from "./_lib/bosta-api.js";
import { bookShipment, checkShipment, clearShipment, publicShipment, readShipment, shipmentError, shipmentLabel, shipmentProblems } from "./_lib/shipments.js";
import { findGovernorate } from "../shared/bosta.js";

/**
 * An order's Bosta booking.
 *
 * GET ?problems=1             { problems } on every open order   (viewer and up)
 * GET ?orderId=…             { configured, shipment }            (viewer and up)
 * GET ?orderId=…&districts=1 { districts } in its governorate    (viewer and up)
 * POST { orderId, action }   "book", "check", "clear" or "label" (manager and up)
 *
 * Booking sends a real courier, so only a person's press in the admin may call it.
 */
export async function orderShipment(event, { db, key, userId, api = bosta }) {
  if (!db) return json(500, { error: "Server misconfigured: Supabase env vars are missing" });
  const post = event.httpMethod === "POST";
  if (!post && event.queryStringParameters?.problems) {
    try {
      return json(200, { problems: await shipmentProblems(db) });
    } catch (err) {
      return shipmentError(err);
    }
  }
  const parsed = post ? parseJsonBody(event, 8192) : { value: {} };
  if (parsed.response) return parsed.response;
  const body = parsed.value;
  const orderId = post ? body.orderId : event.queryStringParameters?.orderId;
  if (!isUuid(orderId)) return json(400, { error: "orderId is required" });

  try {
    if (!post && !event.queryStringParameters?.districts) {
      return json(200, { configured: Boolean(key), shipment: publicShipment(await readShipment(db, orderId)) });
    }
    if (post && !key) return json(409, { code: "NO_KEY", error: "Add your Bosta key to Netlify as BOSTA_API_KEY first." });
    if (post && body.action === "check") return await checkShipment({ db, bosta: api, key, orderId });
    if (post && body.action === "clear") return await clearShipment({ db, body, orderId });
    if (post && body.action === "label") return await shipmentLabel({ db, bosta: api, key, body, orderId });
    if (post && body.action !== "book") return json(400, { error: "Unknown action" });

    const { data: order, error } = await db
      .from("orders")
      .select("id, order_code, order_type, status, customer_name, shipping, totals, order_items(name, qty)")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) return json(404, { error: "Order not found" });
    if (post) return await bookShipment({ db, bosta: api, key, body, order, userId });

    const governorate = findGovernorate(order.shipping?.address?.governorate);
    try {
      return json(200, { districts: governorate ? await api.bostaDistricts(governorate.bosta) : [] });
    } catch (err) {
      return json(502, { error: err.message });
    }
  } catch (err) {
    return shipmentError(err);
  }
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  const admin = await requireAdmin(event);
  if (!admin.ok) return admin.response;
  return orderShipment(event, { db: getSupabaseAdmin(), key: (process.env.BOSTA_API_KEY || "").trim(), userId: admin.user.id });
};
