// Bosta calls this whenever a parcel's state changes. The address is public, so a message counts
// only with the secret set in Bosta's dashboard (header "Authorization") and in Netlify.
import { json } from "./_lib/http.js";
import { parseJsonBody } from "./_lib/schema.js";
import { getSupabaseAdmin } from "./_lib/supabase-admin.js";
import { applyUpdate, isFromBosta, MIN_SECRET_LENGTH, readUpdate } from "./_lib/bosta-tracking.js";

export async function bostaWebhook(event, { db, secret }) {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  if (secret.length < MIN_SECRET_LENGTH) return json(503, { error: "Not set up" });
  if (!isFromBosta(event.headers, secret)) return json(401, { error: "Not allowed" });

  const parsed = parseJsonBody(event, 16 * 1024);
  if (parsed.response) return parsed.response;
  const update = readUpdate(parsed.value);
  if (!update) return json(400, { error: "Not a delivery update" });

  try {
    if (!db) throw new Error("Supabase env vars are missing");
    // Parcels booked in Bosta's dashboard are "ignored": we don't know their orders.
    return json(200, { result: await applyUpdate(db, update) });
  } catch (err) {
    // An error answer lets Bosta send it again.
    console.error("bosta-webhook failed:", err?.message);
    return json(500, { error: "Not saved" });
  }
}

export const handler = (event) =>
  bostaWebhook(event, { db: getSupabaseAdmin(), secret: (process.env.BOSTA_WEBHOOK_SECRET || "").trim() });
