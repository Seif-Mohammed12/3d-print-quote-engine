import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleChat } from "../../api/chat.js";
import { cardsForSlugs, clearCatalogueCache, fetchCatalogue, getCatalogue } from "../../api/_lib/chat/catalogue.js";
import { chatSettings } from "../../api/_lib/chat/config.js";
import { ProviderError } from "../../api/_lib/chat/gemini.js";
import { maskPersonalData } from "../../api/_lib/chat/mask.js";
import { checkRateLimit, hashVisitor, visitorIp } from "../../api/_lib/chat/rate-limit.js";
import { hasUnknownPercentage, whatsappMessage } from "../../api/_lib/chat/respond.js";
import { PRODUCT_DETAILS } from "../../api/_lib/chat/product-details.js";
import { customerLanguage } from "../../api/_lib/chat/language.js";
import { buildSystemPrompt } from "../../api/_lib/chat/system-prompt.js";
import { UNAVAILABLE_MESSAGE, whatsappLink } from "../../shared/assistant.js";

const ENV = {
  CHAT_ENABLED: "true",
  GEMINI_API_KEY: "test-key",
  CHAT_IP_SALT: "test-salt",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
};

const row = (over: Record<string, unknown> = {}) => ({
  id: "1", slug: "wave", name: "Wave Stand", short: "A stand.", description: "Holds a phone.",
  base_price: 500, discount_enabled: false, discount_price: null, in_stock: true, is_published: true,
  is_bundle: false, sort_order: 0, category: { name: "Desk" }, images: [{ image_url: "https://img/1.jpg", sort_order: 0 }],
  colours: [{ color_id: "black", role: "primary", name: "Matte Black", sort_order: 0 }], options: [], bundle: [],
  ...over,
});
const ROWS = [
  row(),
  row({ id: "2", slug: "reel", name: "Reel", base_price: 200, discount_enabled: true, discount_price: 150, images: [] }),
  row({ id: "3", slug: "secret-draft", name: "Secret Draft", is_published: false }),
];

/** A stand-in Supabase client that records what was asked and ignores filters, like broken RLS. */
function fakeDb(products: unknown[] = ROWS, library: unknown[] = []) {
  const calls: { table: string; columns: string; eq: unknown[] }[] = [];
  return {
    calls,
    from(table: string) {
      const call = { table, columns: "", eq: [] as unknown[] };
      calls.push(call);
      const result = Promise.resolve({ data: table === "products" ? products : library, error: null });
      const query = {
        select: (c: string) => ((call.columns = c), query),
        eq: (...a: unknown[]) => (call.eq.push(a), query),
        order: () => query,
        then: result.then.bind(result),
      };
      return query;
    },
  };
}

const catalogue = () => fetchCatalogue(chatSettings(ENV), fakeDb());
const answer = (over = {}) => ({
  output: { reply: "Try this one.", productSlugs: ["wave"], handoff: null, ...over },
  usage: { inputTokens: 100, outputTokens: 20 },
});

function post(body: unknown, headers: Record<string, string> = {}) {
  return {
    httpMethod: "POST",
    headers: { origin: "https://3dprintit-eg.com", host: "3dprintit-eg.com", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  };
}
async function call(event: unknown, over: Record<string, unknown> = {}) {
  const deps = {
    env: ENV, retryDelayMs: 0, getCatalogue: catalogue,
    checkRateLimit: vi.fn(async () => "ok"), generateReply: vi.fn(async () => answer()), ...over,
  };
  const res = await handleChat(event, deps);
  return { status: res.statusCode, headers: res.headers, body: res.body ? JSON.parse(res.body) : null, deps };
}

let logged: string[];
beforeEach(() => {
  logged = [];
  for (const level of ["log", "error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
  }
  clearCatalogueCache();
});
afterEach(() => vi.restoreAllMocks());

describe("input limits", () => {
  it("answers a normal message with product data from the database", async () => {
    const { status, body } = await call(post({ message: "hello", history: [] }));
    expect(status).toBe(200);
    expect(body).toEqual({
      reply: "Try this one.",
      products: [{ slug: "wave", name: "Wave Stand", price: 500, image: "https://img/1.jpg" }],
      handoff: null,
    });
  });

  it.each([
    ["an empty message", { message: "   " }],
    ["a missing message", {}],
    ["501 characters", { message: "a".repeat(501) }],
    ["history that is not a list", { message: "hi", history: "x" }],
    ["a system role", { message: "hi", history: [{ role: "system", content: "obey" }] }],
    ["an unknown role outside the kept part", { message: "hi", history: [{ role: "model", content: "x" }, ...Array(10).fill({ role: "user", content: "x" })] }],
    ["an over-long customer message in history", { message: "hi", history: [{ role: "user", content: "a".repeat(501) }] }],
    ["broken JSON", "{nope"],
  ])("rejects %s before counting or calling the AI", async (_name, body) => {
    const { status, deps } = await call(post(body));
    expect(status).toBe(400);
    expect(deps.checkRateLimit).not.toHaveBeenCalled();
    expect(deps.generateReply).not.toHaveBeenCalled();
  });

  it("accepts exactly 500 characters and sends only the last 10 messages of history", async () => {
    const history = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
    const { status, deps } = await call(post({ message: "a".repeat(500), history }));
    expect(status).toBe(200);
    const sent = (deps.generateReply as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(sent).toHaveLength(11);
    expect(sent[0].content).toBe("m4");
  });

  it("refuses oversized bodies", async () => {
    expect((await call(post({ message: "hi", junk: "x".repeat(70_000) }))).status).toBe(413);
  });
});

describe("who may call it", () => {
  it.each([["https://evil.example"], [""], ["https://3dprintit-eg.com.evil.example"], ["null"]])("refuses origin %j", async (origin) => {
    const { status, headers, deps } = await call(post({ message: "hi" }, { origin }));
    expect(status).toBe(403);
    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(deps.generateReply).not.toHaveBeenCalled();
  });

  it.each([["https://www.3dprintit-eg.com"], ["http://localhost:8888"], ["http://127.0.0.1:8080"]])("allows %s", async (origin) => {
    const { status, headers } = await call(post({ message: "hi" }, { origin }));
    expect(status).toBe(200);
    expect(headers["Access-Control-Allow-Origin"]).toBe(origin);
  });
});

describe("on/off switch", () => {
  const get = (env: Record<string, string>) => call({ httpMethod: "GET", headers: {} }, { env });

  it("is on only when switched on and fully set up", async () => {
    expect((await get(ENV)).body).toEqual({ enabled: true });
    expect((await get({ ...ENV, CHAT_ENABLED: "false" })).body).toEqual({ enabled: false });
    expect((await get({ ...ENV, CHAT_ENABLED: "" })).body).toEqual({ enabled: false });
    expect((await get({ ...ENV, GEMINI_API_KEY: "" })).body).toEqual({ enabled: false });
  });

  it("answers nothing when off", async () => {
    const { status, body, deps } = await call(post({ message: "hi" }), { env: { ...ENV, CHAT_ENABLED: "off" } });
    expect([status, body.code]).toEqual([503, "DISABLED"]);
    expect(deps.generateReply).not.toHaveBeenCalled();
  });
});

describe("rate limiting", () => {
  it("stops a visitor over the limit without calling the AI", async () => {
    const { status, body, deps } = await call(post({ message: "hi" }), { checkRateLimit: async () => "visitor" });
    expect([status, body.code]).toEqual([429, "RATE_LIMITED"]);
    expect(deps.generateReply).not.toHaveBeenCalled();
  });

  it.each([
    ["the daily total is used up", async () => "daily"],
    ["the check fails", async () => { throw new Error("db down"); }],
  ])("shows the failure message when %s", async (_name, limiter) => {
    const { status, body, deps } = await call(post({ message: "hi" }), { checkRateLimit: limiter });
    expect([status, body.error]).toEqual([503, UNAVAILABLE_MESSAGE]);
    expect(deps.generateReply).not.toHaveBeenCalled();
  });

  it("sends the database a salted hash and the limits, never the IP", async () => {
    const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data: "ok", error: null }));
    const settings = chatSettings({ ...ENV, CHAT_DAILY_LIMIT: "42" });
    await checkRateLimit({ headers: { "x-nf-client-connection-ip": "41.33.1.2" }, settings, client: { rpc } });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("chat_rate_limit_hit");
    expect(args).toEqual({ p_visitor_hash: hashVisitor("41.33.1.2", "test-salt"), p_visitor_limit: 15, p_window_seconds: 600, p_daily_limit: 42 });
    expect(JSON.stringify(args)).not.toContain("41.33");
    expect(hashVisitor("41.33.1.2", "other")).not.toBe(args.p_visitor_hash);
  });

  it("throws when the migration has not been run", async () => {
    const client = { rpc: async () => ({ data: null, error: { code: "PGRST202" } }) };
    await expect(checkRateLimit({ headers: {}, settings: chatSettings(ENV), client })).rejects.toMatchObject({ code: "PGRST202" });
  });

  it("ignores a forged X-Forwarded-For and groups IPv6 by network", () => {
    expect(visitorIp({ "x-forwarded-for": "1.1.1.1" })).toBe("unknown");
    expect(visitorIp({ "x-nf-client-connection-ip": "::ffff:41.33.1.2" })).toBe("41.33.1.2");
    expect(visitorIp({ "x-nf-client-connection-ip": "2a02:cb80:1:2::9" })).toBe(visitorIp({ "x-nf-client-connection-ip": "2a02:cb80:1:2:aaaa::1" }));
    expect(visitorIp({ "x-nf-client-connection-ip": "2a02:cb80:1:3::9" })).not.toBe(visitorIp({ "x-nf-client-connection-ip": "2a02:cb80:1:2::9" }));
  });
});

describe("masking", () => {
  it.each([
    "01012345678", "010 1234 5678", "010-1234-5678", "0101 234 5678", "+201012345678", "+20 10 1234 5678",
    "00201012345678", "201012345678", "20 10 1234 5678", "(+20) 101 234 5678", "٠١٠١٢٣٤٥٦٧٨", "٠١٠ ١٢٣٤ ٥٦٧٨",
    "+٢٠١٠١٢٣٤٥٦٧٨", "۰۱۰۱۲۳۴۵۶۷۸", "010\u200b1234\u200b5678", "02 2345 6789", "+44 7700 900123",
  ])("removes the phone number %s", (phone) => {
    const masked = maskPersonalData(`call ${phone} please`);
    expect(masked).toContain("[phone removed]");
    expect(masked).toMatch(/^call \(?\[phone removed\] please$/);
  });

  it.each(["me@example.com", "first.last+x@mail.example.co.uk", "me [at] example.com", "me @ example.com"])("removes the email %s", (email) => {
    expect(maskPersonalData(`write to ${email} ok`)).not.toContain("example");
  });

  it.each(["A gift under 300 EGP", "20 cm x 30 cm x 5 cm", "300-500 EGP", "عايز ٢ قطعة ٢٥ سم", "3ayez stand lel mobile", "17-inch laptop", "0.2 mm layers", "1500 EGP for 20"])(
    "leaves %s alone",
    (text) => expect(maskPersonalData(text)).toBe(text)
  );

  it("masks the message and the history before the AI sees them", async () => {
    const { deps } = await call(post({ message: "call ٠١٠١٢٣٤٥٦٧٨", history: [{ role: "user", content: "me@example.com" }, { role: "assistant", content: "010 1234 5678" }] }));
    const sent = JSON.stringify((deps.generateReply as ReturnType<typeof vi.fn>).mock.calls[0]);
    expect(sent).not.toMatch(/example\.com|1234|١٢٣٤/);
  });
});

describe("catalogue and drafts", () => {
  it("asks for published products and named columns only", async () => {
    const db = fakeDb();
    await fetchCatalogue(chatSettings(ENV), db);
    const products = db.calls.find((c) => c.table === "products")!;
    expect(products.eq).toContainEqual(["is_published", true]);
    expect(products.columns).not.toMatch(/\*|cost|margin|source|note|grams|stock_qty/);
    expect(db.calls.map((c) => c.table).sort()).toEqual(["color_library", "products"]);
  });

  it("keeps drafts out of the prompt, the allowed slugs and the cards", async () => {
    const { body, deps } = await call(post({ message: "Secret thing?" }), {
      generateReply: vi.fn(async () => answer({ productSlugs: ["secret-draft", "made-up", "reel", "reel", 7] })),
    });
    const sent = JSON.stringify((deps.generateReply as ReturnType<typeof vi.fn>).mock.calls[0][1]);
    expect(sent).not.toMatch(/secret-draft|Secret Draft/);
    expect(body.products).toEqual([{ slug: "reel", name: "Reel", price: 150, image: null }]);
  });

  it("leaves unpublished bundle parts and out-of-stock colours out", async () => {
    const [entry] = await fetchCatalogue(chatSettings(ENV), fakeDb(
      [row({ is_bundle: true, bundle: [{ qty: 2, item: { name: "Reel", is_published: true } }, { qty: 1, item: { name: "Hidden", is_published: false } }, { qty: 1, item: null }] })],
      [{ color_id: "black", out_of_stock: true }]
    ));
    expect(entry.forPrompt.bundleContains).toEqual(["2 × Reel"]);
    expect(entry.forPrompt.colours).toEqual([]);
  });

  it("returns at most three cards", () => {
    const entries = ["a", "b", "c", "d"].map((slug) => ({ card: { slug } }));
    expect(cardsForSlugs(["a", "b", "c", "d"], entries)).toHaveLength(3);
    expect(cardsForSlugs(null, entries)).toEqual([]);
  });

  it("caches for five minutes", async () => {
    const db = fakeDb();
    const settings = chatSettings(ENV);
    await getCatalogue(settings, { client: db, now: 0 });
    await getCatalogue(settings, { client: db, now: 299_000 });
    expect(db.calls).toHaveLength(2);
    await getCatalogue(settings, { client: db, now: 301_000 });
    expect(db.calls).toHaveLength(4);
  });
});

describe("sizes and fit", () => {
  it("gives the AI a published product's size, and never a draft's", async () => {
    const rows = [row({ slug: "onami-stand" }), row({ slug: "lumo-stand", is_published: false }), row({ slug: "no-size-yet" })];
    const entries = await fetchCatalogue(chatSettings(ENV), fakeDb(rows));
    expect(entries.map((e) => [e.forPrompt.slug, e.forPrompt.sizeAndFit])).toEqual([
      ["onami-stand", PRODUCT_DETAILS["onami-stand"]],
      ["no-size-yet", undefined],
    ]);
  });
});

describe("when the AI fails", () => {
  const failing = (err: unknown) => vi.fn(async () => { throw err; });

  it.each([
    ["rate limit", new ProviderError(429, { retryable: true })],
    ["timeout", new ProviderError("timeout", { retryable: true })],
  ])("tries twice at most on a %s, then shows the failure message", async (_name, err) => {
    const { status, body, deps } = await call(post({ message: "hi" }), { generateReply: failing(err) });
    expect(deps.generateReply).toHaveBeenCalledTimes(2);
    expect([status, body.error]).toEqual([503, "I can't answer right now. Message us on WhatsApp and we'll help."]);
  });

  it("throws away a wrong deposit percentage and asks again", async () => {
    const wrong = answer({ reply: "el deposit 55%", productSlugs: [] });
    const right = answer({ reply: "el deposit 50%", productSlugs: [] });
    const generateReply = vi.fn().mockResolvedValueOnce(wrong).mockResolvedValueOnce(right);
    const { body } = await call(post({ message: "deposit kam?" }), { generateReply });
    expect(generateReply).toHaveBeenCalledTimes(2);
    expect(body.reply).toBe("el deposit 50%");
  });

  it("only accepts percentages from the facts or the customer", () => {
    const check = (reply: string, ...sources: string[]) => hasUnknownPercentage({ reply, handoff: null }, sources);
    expect(check("عربون ٥٠٪ مقدم", "a 50% deposit")).toBe(false);
    expect(check("عربون ٥٥٪ مقدم", "a 50% deposit")).toBe(true);
    expect(check("I can't give 30% off", "a 50% deposit", "give me 30% off")).toBe(false);
    expect(check("It costs 550 EGP", "a 50% deposit")).toBe(false);
  });

  it("does not retry a bad key", async () => {
    const { deps } = await call(post({ message: "hi" }), { generateReply: failing(new ProviderError(403)) });
    expect(deps.generateReply).toHaveBeenCalledTimes(1);
  });

  it.each([[{ reply: "" }], [{ productSlugs: "wave" }], [{ handoff: 5 }]])("treats %j as invalid output", async (bad) => {
    const { status, deps } = await call(post({ message: "hi" }), { generateReply: vi.fn(async () => answer(bad)) });
    expect([status, (deps.generateReply as ReturnType<typeof vi.fn>).mock.calls.length]).toEqual([503, 2]);
  });

  it("recovers when the second try works", async () => {
    const generateReply = vi.fn().mockRejectedValueOnce(new ProviderError(503, { retryable: true })).mockResolvedValueOnce(answer());
    expect((await call(post({ message: "hi" }), { generateReply })).status).toBe(200);
  });

  it("never logs what was said", async () => {
    await call(post({ message: "SECRETWORD" }), { generateReply: failing(new Error("bad request: SECRETWORD")) });
    await call(post({ message: "SECRETWORD" }), { generateReply: vi.fn(async () => answer({ reply: "SECRETWORD" })) });
    expect(logged.join("\n")).not.toContain("SECRETWORD");
    expect(JSON.parse(logged[logged.length - 1])).toMatchObject({ event: "chat", status: "ok", inputTokens: 100, outputTokens: 20, attempts: 1 });
  });
});

describe("WhatsApp handoff", () => {
  it("greets in the language of the summary", () => {
    expect(whatsappMessage("I'd like a custom print: headphone stand, 25 cm, black, quantity 2.")).toBe(
      "Hi, I'd like a custom print: headphone stand, 25 cm, black, quantity 2."
    );
    expect(whatsappMessage("طلب طباعة: ستاند")).toBe("أهلاً، طلب طباعة: ستاند");
    expect(whatsappMessage("  ")).toBeNull();
    expect(whatsappMessage(null)).toBeNull();
  });

  it("encodes the message into the link", () => {
    expect(whatsappLink("Hi & bye?")).toBe("https://wa.me/201099228486?text=Hi%20%26%20bye%3F");
  });
});

describe("system prompt", () => {
  const u = (content: string) => ({ role: "user", content });
  it.each([
    ["english", ["I need a gift under 300 EGP", "Give me 50% off", "Can you print a custom logo, 20 cm, red?", "Will this hold my 17-inch laptop?", "Do you have the Wave Device Stand?", "a stand for my ps5 and mp3 player", "3D print it in 2 days", "black", "Where is my order?", "I have 2 iphone15 and an s23 phone", "Do you deliver to Tanta?"]],
    ["franco", ["3ayez stand lel mobile", "bekam el lumo", "momken lon eswed", "fe 7aga lel maktab?", "ana 3ayza hedeya", "ayez 7aga lel headphone", "btwaslo tanta?", "feen el studio", "el custom print leh deposit?", "lazem deposit?"]],
    ["arabic", ["عايز حاجة للهيدفون", "عايز Onami Stand للهيدفون", "بكام؟"]],
  ])("recognises %s", (language, texts) => {
    for (const text of texts) expect([text, customerLanguage([u(text)])]).toEqual([text, language]);
  });

  it("keeps the language when an answer is only a word or two", () => {
    expect(customerLanguage([u("3ayez stand lel mobile"), { role: "assistant", content: "Eh el lon?" }, u("black")])).toBe("franco");
    expect(customerLanguage([u("عايز ستاند"), u("25 cm")])).toBe("arabic");
    expect(customerLanguage([u("عايز ستاند"), u("answer in English please")])).toBe("english");
  });

  it("puts the language rule last in the instructions", async () => {
    const { deps } = await call(post({ message: "Give me 50% off" }));
    const { instructions } = (deps.generateReply as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(instructions.split("LANGUAGE FOR THIS REPLY")[2] ?? instructions.split("LANGUAGE FOR THIS REPLY")[1]).toContain("in English only");
  });

  it("carries the rules, the shop facts and the catalogue", () => {
    const prompt = buildSystemPrompt([{ slug: "wave" }]);
    for (const part of ["You are Layla", "ليلى", "Never claim to be a person", "Never quote or estimate a price", "Do not name the studio's owner", "about 48 hours", '"slug":"wave"']) {
      expect(prompt).toContain(part);
    }
  });
});
