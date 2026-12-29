import { cardsForSlugs } from "./catalogue.js";
import { RETRY_DELAY_MS } from "./config.js";
import { generateReply as geminiReply, ProviderError } from "./gemini.js";
import { customerLanguage } from "./language.js";
import { maskPersonalData } from "./mask.js";
import { buildSystemPrompt } from "./system-prompt.js";

const MAX_REPLY_CHARS = 1200;
const MAX_HANDOFF_CHARS = 300;

export function replySchema(slugs) {
  return {
    type: "object",
    properties: {
      // First on purpose: the AI writes fields in this order, so it picks products, then the text.
      productSlugs: {
        type: "array",
        maxItems: 3,
        items: slugs.length ? { type: "string", enum: slugs } : { type: "string" },
        description: "Slugs from the catalogue, or an empty list.",
      },
      reply: { type: "string", description: "The text the customer reads. Plain text, usually 1 to 3 sentences. Names only products listed in productSlugs." },
      handoff: {
        type: ["string", "null"],
        description: "The customer's message to the studio on WhatsApp, or null.",
      },
    },
    required: ["productSlugs", "reply", "handoff"],
    additionalProperties: false,
  };
}

/** Every percentage in a text as plain digits, "50%" and "٥٠٪" alike. */
function percentages(text) {
  const plain = String(text || "").replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return [...plain.matchAll(/(\d+(?:[.,\u066B]\d+)?)\s*[%\u066A]|[%\u066A]\s*(\d+)/g)].map((m) => m[1] || m[2]);
}

/**
 * The AI once told a customer the deposit was 55% instead of 50%. A percentage has to come from
 * our facts or from the customer; anything else is thrown away and asked for again.
 */
export function hasUnknownPercentage(output, sources) {
  const known = new Set(sources.flatMap(percentages));
  return [output.reply, output.handoff].flatMap(percentages).some((n) => !known.has(n));
}

function checkOutput(output) {
  const reply = typeof output?.reply === "string" ? output.reply.replace(/\*\*/g, "").trim() : "";
  const handoffOk = output?.handoff == null || typeof output.handoff === "string";
  if (!reply || !Array.isArray(output.productSlugs) || !handoffOk) {
    throw new ProviderError("invalid_output", { retryable: true });
  }
  return { reply: reply.slice(0, MAX_REPLY_CHARS), productSlugs: output.productSlugs, handoff: output.handoff };
}

/** The WhatsApp text: a greeting in the language of the summary, then the summary. */
export function whatsappMessage(handoff) {
  const summary = String(handoff || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_HANDOFF_CHARS);
  if (!summary) return null;
  return /[\u0600-\u06FF]/.test(summary) ? `أهلاً، ${summary}` : `Hi, ${summary}`;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Masks, asks the AI (retrying once at most), and turns its answer into what the widget shows. */
export async function respond(
  { message, history },
  { entries, apiKey, model, generateReply = geminiReply, retryDelayMs = RETRY_DELAY_MS }
) {
  const messages = [...history, { role: "user", content: message }].map(({ role, content }) => ({
    role,
    content: maskPersonalData(content),
  }));
  const context = {
    instructions: buildSystemPrompt(entries.map((e) => e.forPrompt), customerLanguage(messages)),
    schema: replySchema(entries.map((e) => e.card.slug)),
    apiKey,
    model,
  };

  const usage = { inputTokens: 0, outputTokens: 0, attempts: 0, aiMs: 0 };
  const attempt = async () => {
    usage.attempts += 1;
    const began = Date.now();
    let result;
    try {
      result = await generateReply(messages, context);
    } finally {
      usage.aiMs += Date.now() - began;
    }
    usage.inputTokens += result.usage?.inputTokens || 0;
    usage.outputTokens += result.usage?.outputTokens || 0;
    const checked = checkOutput(result.output);
    const customerText = messages.filter((m) => m.role === "user").map((m) => m.content);
    if (hasUnknownPercentage(checked, [context.instructions, ...customerText])) {
      throw new ProviderError("wrong_percentage", { retryable: true });
    }
    return checked;
  };

  let answer;
  try {
    answer = await attempt();
  } catch (err) {
    if (!err?.retryable) throw err;
    await wait(retryDelayMs);
    answer = await attempt();
  }

  return {
    reply: answer.reply,
    products: cardsForSlugs(answer.productSlugs, entries),
    handoff: whatsappMessage(answer.handoff),
    usage,
  };
}
