import { MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS, UNAVAILABLE_MESSAGE } from "../../shared/assistant.js";

export type ChatProduct = { slug: string; name: string; price: number; image: string | null };

export type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  products?: ChatProduct[];
  /** Text for the WhatsApp button; null shows no button. */
  handoff?: string | null;
  /** An error shown in the chat. Never sent back to the server as history. */
  failed?: boolean;
};

export type ChatAnswer = { reply: string; products: ChatProduct[]; handoff: string | null };

/** `message` is safe to show the customer. `disabled` means the assistant was switched off. */
export class ChatError extends Error {
  constructor(message: string, readonly disabled = false) {
    super(message);
  }
}

const ENDPOINT = "/api/chat";
/** Longer than the server's two attempts together. */
const CLIENT_TIMEOUT_MS = 35_000;

export async function isChatEnabled(): Promise<boolean> {
  try {
    const res = await fetch(ENDPOINT);
    return res.ok && (await res.json())?.enabled === true;
  } catch {
    return false;
  }
}

export function historyFor(messages: ChatMessage[]) {
  return messages
    .filter((m) => !m.failed)
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ role, content }) => ({ role, content }));
}

export async function sendChatMessage(message: string, previous: ChatMessage[], signal: AbortSignal): Promise<ChatAnswer> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort);
  const timer = window.setTimeout(abort, CLIENT_TIMEOUT_MS);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message.slice(0, MAX_MESSAGE_CHARS), history: historyFor(previous) }),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new ChatError(typeof data?.error === "string" ? data.error : UNAVAILABLE_MESSAGE, data?.code === "DISABLED");
    }
    if (typeof data?.reply !== "string") throw new ChatError(UNAVAILABLE_MESSAGE);
    return { reply: data.reply, products: Array.isArray(data.products) ? data.products : [], handoff: data.handoff || null };
  } catch (err) {
    throw err instanceof ChatError ? err : new ChatError(UNAVAILABLE_MESSAGE);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

/** Right to left when most of the letters are Arabic, so "3D Print It ..." can't flip a message. */
export function textDirection(text: string): "rtl" | "ltr" {
  const arabic = (text.match(/[\u0600-\u06FF\u0750-\u077F]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return arabic > latin ? "rtl" : "ltr";
}

const HIDDEN_PREFIXES = ["/admin", "/product-checkout", "/checkout", "/product-cart", "/cart"];

/** Admin and checkout pages, plus the cart, where the button would sit over the way to pay. */
export function isChatHiddenOn(pathname: string) {
  return HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
