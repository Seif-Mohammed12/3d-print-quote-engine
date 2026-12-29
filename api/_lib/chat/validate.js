import { MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from "../../../shared/assistant.js";
import { MAX_ASSISTANT_CHARS } from "./config.js";

const ROLES = new Set(["user", "assistant"]);

function clean(value) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/** Returns { value: { message, history } } or { error }. */
export function validateChatRequest(body) {
  if (typeof body?.message !== "string") return { error: "Please type a message." };
  const message = clean(body.message);
  if (!message) return { error: "Please type a message." };
  if (message.length > MAX_MESSAGE_CHARS) return { error: `Messages can be up to ${MAX_MESSAGE_CHARS} characters.` };

  const rawHistory = body.history ?? [];
  if (!Array.isArray(rawHistory)) return { error: "The chat history is not valid." };

  // Roles are checked on everything sent, not only on the part that is kept.
  if (rawHistory.some((m) => !ROLES.has(m?.role) || typeof m?.content !== "string")) {
    return { error: "The chat history is not valid." };
  }

  const history = [];
  for (const { role, content } of rawHistory.slice(-MAX_HISTORY_MESSAGES)) {
    const text = clean(content);
    if (!text) continue;
    if (role === "user" && text.length > MAX_MESSAGE_CHARS) return { error: "The chat history is not valid." };
    history.push({ role, content: text.slice(0, MAX_ASSISTANT_CHARS) });
  }
  return { value: { message, history } };
}
