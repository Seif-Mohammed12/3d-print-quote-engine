import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create };
  },
}));

import { generateReply } from "../../api/_lib/chat/gemini.js";

const context = { instructions: "rules", schema: { type: "object" }, apiKey: "k", model: "m" };
const run = () => generateReply([{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }], context);

describe("Gemini adapter", () => {
  beforeEach(() => {
    create.mockReset();
  });

  it("asks Google not to store the chat, caps tokens, sets a timeout and leaves retries to us", async () => {
    create.mockResolvedValue({ status: "completed", output_text: '{"reply":"x"}', usage: { total_input_tokens: 5, total_output_tokens: 2, total_thought_tokens: 1 } });
    await expect(run()).resolves.toEqual({ output: { reply: "x" }, usage: { inputTokens: 5, outputTokens: 3 } });
    const [params, options] = create.mock.calls[0];
    expect(params).toMatchObject({ store: false, model: "m", system_instruction: "rules", generation_config: { max_output_tokens: 1000 } });
    expect(params.input.map((s: { type: string }) => s.type)).toEqual(["user_input", "model_output", "user_input"]);
    expect(options).toEqual({ timeout_ms: 12_000, retries: { strategy: "none" } });
  });

  it.each([[429, true], [408, true], [503, true], [400, false], [403, false]])("status %i: retryable %s", async (status, retryable) => {
    create.mockImplementation(async () => {
      throw Object.assign(new Error("echoes the prompt"), { status });
    });
    const err = await run().catch((e: unknown) => e);
    expect(err).toMatchObject({ name: "ProviderError", code: String(status), retryable });
    expect(String(err)).not.toContain("echoes");
  });

  it("names a badly pasted key instead of calling it a connection problem", async () => {
    const bad = generateReply([{ role: "user", content: "a" }], { ...context, apiKey: "abc\n" });
    await expect(bad).rejects.toMatchObject({ code: "key_format", retryable: false });
    expect(create).not.toHaveBeenCalled();
  });

  it("treats timeouts, cut-off answers and broken JSON as worth one more try", async () => {
    create.mockRejectedValueOnce(Object.assign(new Error("x"), { name: "RequestTimeoutError" }));
    await expect(run()).rejects.toMatchObject({ code: "timeout", retryable: true });
    create.mockResolvedValueOnce({ status: "incomplete", output_text: '{"re' });
    await expect(run()).rejects.toMatchObject({ code: "status_incomplete", retryable: true });
    create.mockResolvedValueOnce({ status: "completed", output_text: "not json" });
    await expect(run()).rejects.toMatchObject({ code: "invalid_json", retryable: true });
  });
});
