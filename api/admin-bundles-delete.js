import { json } from "./_lib/http.js";
import { requireAdmin } from "./_lib/admin-auth.js";
import { refreshesCatalogue } from "./_lib/catalogue-cache.js";

export const handler = refreshesCatalogue(async (event) => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  const auth = await requireAdmin(event);
  if (!auth.ok) return auth.response;
  const { supabase } = auth;

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const id = String(payload.id || "").trim();
  if (!id) return json(400, { error: "id is required" });

  const { error } = await supabase.from("product_bundles").delete().eq("id", id);
  if (error) return json(500, { error: error.message });
  return json(200, { ok: true });
});

