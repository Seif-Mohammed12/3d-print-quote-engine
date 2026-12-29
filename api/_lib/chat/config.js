// Server settings for the assistant. The name, WhatsApp number and message limits shared with
// the website are in shared/assistant.js.

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_DAILY_LIMIT = 500;

export const VISITOR_LIMIT = 15;
export const VISITOR_WINDOW_SECONDS = 10 * 60;

/** Replies sent back as history can be longer than a customer's message, but not unbounded. */
export const MAX_ASSISTANT_CHARS = 1500;
export const MAX_BODY_BYTES = 64 * 1024;

export const CATALOGUE_TTL_MS = 5 * 60 * 1000;

/** Thinking tokens count towards this, so it is roomier than a three-sentence reply needs. */
export const MAX_OUTPUT_TOKENS = 1000;
export const REQUEST_TIMEOUT_MS = 12_000;
export const RETRY_DELAY_MS = 800;

function isOn(value) {
  return ["true", "1", "on", "yes"].includes(String(value || "").trim().toLowerCase());
}

/** Reads the environment on each call so a changed setting never sticks in a warm function. */
export function chatSettings(env = process.env) {
  const daily = Number.parseInt(env.CHAT_DAILY_LIMIT || "", 10);
  const settings = {
    apiKey: env.GEMINI_API_KEY || "",
    model: env.GEMINI_MODEL || DEFAULT_MODEL,
    ipSalt: env.CHAT_IP_SALT || "",
    dailyLimit: Number.isInteger(daily) && daily >= 0 ? daily : DEFAULT_DAILY_LIMIT,
    supabaseUrl: env.SUPABASE_URL || env.VITE_SUPABASE_URL || "",
    anonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "",
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || "",
  };
  const required = {
    GEMINI_API_KEY: settings.apiKey,
    CHAT_IP_SALT: settings.ipSalt,
    SUPABASE_URL: settings.supabaseUrl,
    SUPABASE_ANON_KEY: settings.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: settings.serviceRoleKey,
  };
  const switchedOn = isOn(env.CHAT_ENABLED);
  const missing = Object.keys(required).filter((name) => !required[name]);
  return { ...settings, switchedOn, missing, enabled: switchedOn && missing.length === 0 };
}
