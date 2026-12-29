// Works out which language to answer in, because the AI is unreliable at telling English from
// Franco-Arabic (Egyptian Arabic in Latin letters, like "3ayez stand lel mobile").

/** Digits standing in for Arabic letters inside a word: 3ayez, te7bo, sa7. */
const FRANCO_DIGIT_WORD = /^(?=.*[a-z])(?:[a-z]*[23579][a-z]{2,}|[a-z]{2,}[2357][a-z]*)$/;
const NOT_FRANCO = /^(?:\d+(?:cm|mm|km|kg|gm|in|inch|inches|pcs|pc|piece|pieces|egp|le|nd|rd|th|am|pm|gb|tb|hz|watt|hours?|days?|x)|3d[a-z]*|mp[34]|ps[2-5]|usb[23]|type\d|wh\d+|xm\d|iphone\d+|rtx\d*|gen\d)$/;

/** Words that settle it alone, and words that need company because they also occur in English. */
const STRONG = new Set("ayez ayz aayez awez momken mumkin bekam bkam lel ezay ezayek ezayak shokran shukran mesh msh mafish kwayes hadeya hedeya enta enti aywa keda kda 3ala 7aga andoko andoku andak andek habib gowa ahlan salam tab3an ayza ayzen feen fein tawseel tawsil betwaslo betwasalo betwasaloo leh leih lazem adfa3 3arboon arboon".split(" "));
const WEAK = new Set("fe fi el da di dah ana howa heya eh eih ma w wala bas tab le ya kam ala min men la aw kol".split(" "));

function isFranco(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  let weak = 0;
  for (const word of words) {
    if (STRONG.has(word)) return true;
    // Egyptian "you do ..." verbs (btwaslo, btbe3o). No English word starts with "bt".
    if (/^bt[a-z]{2,}/.test(word)) return true;
    if (FRANCO_DIGIT_WORD.test(word) && !NOT_FRANCO.test(word)) return true;
    if (WEAK.has(word)) weak += 1;
  }
  return weak >= 2 && weak * 2 >= words.length;
}

function languageOf(text) {
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (!arabic && !latin) return null;
  if (arabic >= latin) return "arabic";
  return isFranco(text) ? "franco" : "english";
}

/**
 * "arabic", "franco" or "english". The newest message decides, unless it is only a word or two
 * ("black", "25 cm"): then the last longer message does, so a short answer doesn't switch language.
 */
export function customerLanguage(messages) {
  let newest = null;
  for (const { role, content } of [...messages].reverse()) {
    if (role !== "user") continue;
    const text = content.replace(/\[(?:phone|email) removed\]/g, "");
    const language = languageOf(text);
    if (!language) continue;
    newest ??= language;
    // A short English-looking message says little; short Arabic or Franco is clear on its own.
    if (language !== "english" || (text.match(/[A-Za-z]{2,}/g) || []).length > 2) return language;
  }
  return newest || "english";
}
