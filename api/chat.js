import { UNAVAILABLE_MESSAGE } from "../shared/assistant.js";
import { getCatalogue } from "./_lib/chat/catalogue.js";
import { chatSettings, MAX_BODY_BYTES } from "./_lib/chat/config.js";
import { corsHeadersFor, isAllowedOrigin } from "./_lib/chat/origin.js";
import { checkRateLimit } from "./_lib/chat/rate-limit.js";
import { respond } from "./_lib/chat/respond.js";
import { validateChatRequest } from "./_lib/chat/validate.js";
import { parseJsonBody } from "./_lib/schema.js";

/** Time, outcome, latency and token counts. Never add chat text, IPs or error messages here. */
function log(status, startedAt, extra = {}) {
  console.log(
    JSON.stringify({ event: "chat", at: new Date(startedAt).toISOString(), status, latencyMs: Date.now() - startedAt, ...extra })
  );
}

/**
 * GET  -> { enabled }, so the widget knows whether to show itself.
 * POST { message, history } -> { reply, products, handoff }.
 * `deps` lets the tests replace the database and the AI.
 */
export async function handleChat(event, deps = {}) {
  const startedAt = Date.now();
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const cors = corsHeadersFor(headers.origin, headers.host);
  const send = (statusCode, body) => ({ statusCode, headers: cors, body: JSON.stringify(body) });
  const settings = chatSettings(deps.env);

  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors, body: "" };

  if (event.httpMethod === "GET") {
    if (settings.switchedOn && settings.missing.length) {
      console.error(`chat: CHAT_ENABLED is on but these variables are not set: ${settings.missing.join(", ")}`);
    }
    return send(200, { enabled: settings.enabled });
  }

  if (event.httpMethod !== "POST") return send(405, { code: "METHOD", error: "Method not allowed" });
  if (!isAllowedOrigin(headers.origin, headers.host)) return send(403, { code: "ORIGIN", error: "Not allowed" });
  if (!settings.enabled) return send(503, { code: "DISABLED", error: UNAVAILABLE_MESSAGE });

  const parsed = parseJsonBody(event, MAX_BODY_BYTES);
  if (parsed.response) return send(parsed.response.statusCode, { code: "INVALID", error: "That message could not be read." });
  const { value, error } = validateChatRequest(parsed.value);
  if (error) return send(400, { code: "INVALID", error });

  try {
    const limit = await (deps.checkRateLimit || checkRateLimit)({ headers, settings });
    if (limit === "visitor") {
      log("limited_visitor", startedAt);
      return send(429, {
        code: "RATE_LIMITED",
        error: "That's a lot of messages in a short time. Try again in a few minutes, or message us on WhatsApp.",
      });
    }
    if (limit !== "ok") {
      log("limited_daily", startedAt);
      return send(503, { code: "UNAVAILABLE", error: UNAVAILABLE_MESSAGE });
    }

    const entries = await (deps.getCatalogue || getCatalogue)(settings);
    const { usage, ...answer } = await respond(value, {
      entries,
      apiKey: settings.apiKey,
      model: settings.model,
      generateReply: deps.generateReply,
      retryDelayMs: deps.retryDelayMs,
    });
    log("ok", startedAt, usage);
    const res = send(200, answer);
    // Shows in the browser's network panel; explains a slow reply without any chat text.
    res.headers["Server-Timing"] = `ai;dur=${usage.aiMs}, total;dur=${Date.now() - startedAt}, attempts;desc="${usage.attempts}"`;
    return res;
  } catch (err) {
    // The code only: provider and database messages can repeat what the customer wrote.
    const reason = String(err?.code || err?.name || "unknown").slice(0, 40);
    log("failed", startedAt, { code: reason });
    return send(503, { code: "UNAVAILABLE", error: UNAVAILABLE_MESSAGE, reason });
  }
}

export const handler = (event) => handleChat(event);
