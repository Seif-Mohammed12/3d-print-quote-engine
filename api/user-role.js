import { json } from "./_lib/http.js";
import { getSupabaseForAdminDb } from "./_lib/supabase-admin.js";
import { requireUser } from "./_lib/user-auth.js";
import { unverifiedUserId } from "./_lib/token-user.js";

function parseAllowedAdminEmails() {
  const raw = process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "";
  return raw
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

function logDebug(message, data) {
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  const dataStr = data ? ` | ${JSON.stringify(data)}` : '';
  console.log(`[USER-ROLE-DEBUG ${timestamp}] ${message}${dataStr}`);
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });

  const token = (event.headers?.authorization || event.headers?.Authorization || "").replace(/^Bearer /, "");
  const supabase = getSupabaseForAdminDb(token);
  const readRole = (userId) => supabase.from("admin_users").select("role").eq("id", userId).maybeSingle();

  // Look the role up while the token is being checked. The answer only counts if the check confirms
  // the same user.
  const claimedId = supabase ? unverifiedUserId(token) : null;
  const [auth, claimed] = await Promise.all([requireUser(event), claimedId ? readRole(claimedId) : null]);
  if (!auth.ok) return auth.response;
  if (!supabase) return json(500, { error: "Server misconfigured: Supabase env vars are missing" });

  const { data, error } = claimedId === auth.user.id ? claimed : await readRole(auth.user.id);

  if (error) {
    logDebug('DB query error', { error: error.message });
    return json(500, { error: "Could not check your role." });
  }

  const role = data?.role || null;
  logDebug('DB query result', { userId: auth.user.id, roleFound: role, hadRow: Boolean(data) });

  const allowedEmails = parseAllowedAdminEmails();
  const adminEmailsSet = Boolean(process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL);
  logDebug('Email allowlist check', { adminEmailsConfigured: adminEmailsSet });

  // Mirrors requireAdmin: the allowlist only counts for a confirmed email address.
  const emailConfirmed = Boolean(auth.user?.email_confirmed_at || auth.user?.confirmed_at);
  const isFallbackAdmin = Boolean(
    emailConfirmed && auth.user?.email && allowedEmails.includes(auth.user.email.toLowerCase())
  );
  logDebug('Email fallback result', { isFallbackAdmin, isInAllowlist: isFallbackAdmin });

  const isAdmin = Boolean(role) || isFallbackAdmin;
  const resolvedRole = role || (isFallbackAdmin ? "admin" : null);
  const roleSource = role ? 'DB' : (isFallbackAdmin ? 'email-allowlist' : 'none');
  
  logDebug('Final role decision', { 
    role: resolvedRole, 
    isAdmin, 
    source: roleSource,
    userId: auth.user.id
  });

  return json(200, {
    role: resolvedRole,
    isAdmin,
  });
};
