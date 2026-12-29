// The only file that knows about Google Gemini. To switch provider, write another file that
// exports generateReply(messages, context) with the same behaviour and import it in respond.js.

import { MAX_OUTPUT_TOKENS, REQUEST_TIMEOUT_MS } from "./config.js";

export class ProviderError extends Error {
  constructor(code, { retryable = false } = {}) {
    super(`AI provider error: ${code}`);
    this.name = "ProviderError";
    this.code = String(code);
    this.retryable = retryable;
  }
}

function toProviderError(err) {
  if (err instanceof ProviderError) return err;
  const status = Number(err?.status ?? err?.statusCode ?? err?.code);
  if (Number.isInteger(status) && status >= 400) {
    return new ProviderError(status, { retryable: status === 408 || status === 429 || status >= 500 });
  }
  // Timeouts and dropped connections have no HTTP status. The original message is not kept,
  // because it can contain parts of the request.
  return new ProviderError(/timeout|abort/i.test(`${err?.name} ${err?.message}`) ? "timeout" : "connection", { retryable: true });
}

/**
 * @param messages [{ role: "user" | "assistant", content }], oldest first
 * @param context { instructions, schema, apiKey, model }
 * @returns { output, usage: { inputTokens, outputTokens } } where output is the parsed JSON
 * @throws ProviderError
 */
export async function generateReply(messages, { instructions, schema, apiKey, model }) {
  let GoogleGenAI;
  try {
    // Loaded here so the "is chat on?" check stays quick.
    ({ GoogleGenAI } = await import("@google/genai"));
  } catch {
    // A packaging problem, not a network one: trying again would not help.
    throw new ProviderError("sdk_load");
  }
  // A key pasted with a line break or a hidden character fails before any request is made.
  if (!/^[\x21-\x7E]+$/.test(apiKey)) throw new ProviderError("key_format");

  let interaction;
  try {
    const client = new GoogleGenAI({ apiKey });
    interaction = await client.interactions.create(
      {
        model,
        // Without this Google keeps the conversation for up to 55 days.
        store: false,
        system_instruction: instructions,
        input: messages.map(({ role, content }) => ({
          type: role === "assistant" ? "model_output" : "user_input",
          content: [{ type: "text", text: content }],
        })),
        response_format: { type: "text", mime_type: "application/json", schema },
        generation_config: { max_output_tokens: MAX_OUTPUT_TOKENS, thinking_level: "minimal" },
        automatic_continuation: false,
      },
      // respond.js does the one retry we allow, so the SDK's own retries are off.
      { timeout_ms: REQUEST_TIMEOUT_MS, retries: { strategy: "none" } }
    );
  } catch (err) {
    throw toProviderError(err);
  }

  if (interaction?.status !== "completed") {
    throw new ProviderError(`status_${interaction?.status || "missing"}`, { retryable: true });
  }
  let output;
  try {
    output = JSON.parse(interaction.output_text);
  } catch {
    throw new ProviderError("invalid_json", { retryable: true });
  }
  const usage = interaction.usage || {};
  return {
    output,
    usage: {
      inputTokens: Number(usage.total_input_tokens || 0),
      outputTokens: Number(usage.total_output_tokens || 0) + Number(usage.total_thought_tokens || 0),
    },
  };
}
