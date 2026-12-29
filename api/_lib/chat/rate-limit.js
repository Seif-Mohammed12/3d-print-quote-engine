import crypto from "node:crypto";
import net from "node:net";
import { createClient } from "@supabase/supabase-js";
import { VISITOR_LIMIT, VISITOR_WINDOW_SECONDS } from "./config.js";

/** An IPv6 customer usually has a whole /64 to themselves, so the first half identifies them. */
function ipv6Network(ip) {
  const [head, tail = ""] = ip.split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return groups.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(":");
}

/** Netlify sets this header itself. X-Forwarded-For is ignored: a visitor can write their own. */
export function visitorIp(headers = {}) {
  const ip = String(headers["x-nf-client-connection-ip"] || "").trim();
  const v4 = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (net.isIPv4(v4)) return v4;
  if (net.isIPv6(ip)) return ipv6Network(ip);
  return "unknown";
}

export function hashVisitor(ip, salt) {
  return crypto.createHmac("sha256", salt).update(ip).digest("hex");
}

/**
 * Counts this message and says whether it is allowed: "ok", "visitor" or "daily".
 * Throws when the check cannot be made, so a broken limiter never means unlimited use.
 */
export async function checkRateLimit({ headers, settings, client }) {
  // The only use of the service-role key in the assistant.
  const db =
    client ||
    createClient(settings.supabaseUrl, settings.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db.rpc("chat_rate_limit_hit", {
    p_visitor_hash: hashVisitor(visitorIp(headers), settings.ipSalt),
    p_visitor_limit: VISITOR_LIMIT,
    p_window_seconds: VISITOR_WINDOW_SECONDS,
    p_daily_limit: settings.dailyLimit,
  });
  if (error || !["ok", "visitor", "daily"].includes(data)) {
    throw Object.assign(new Error("Rate limit check failed"), { code: error?.code || "RATE_LIMIT_CHECK" });
  }
  return data;
}
