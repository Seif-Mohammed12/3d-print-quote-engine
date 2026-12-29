// Removes phone numbers and email addresses before a message leaves for the AI provider.

// Zero-width and text-direction characters, which can split a number without being visible.
const INVISIBLE = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

const EMAIL = /[^\s@,;:<>()[\]]{1,64}\s?(?:@|\[at\]|\(at\))\s?[^\s@,;:<>()[\]]{1,190}\.[^\s@.,;:<>()[\]]{2,24}/gi;

const SEP = "[\\s.\\-_/()]{0,3}";
const PHONES = [
  // International: +20 10 1234 5678, 0020 10..., +44 ...
  new RegExp(`(?<!\\d)(?:\\+|00)${SEP}\\d(?:${SEP}\\d){7,14}(?!\\d)`, "g"),
  // Egyptian mobile with the country code but no plus: 20 10 1234 5678
  new RegExp(`(?<!\\d)2${SEP}0${SEP}1${SEP}[0125](?:${SEP}\\d){8}(?!\\d)`, "g"),
  // Local numbers starting with 0: 010 1234 5678, 02 2345 6789
  new RegExp(`(?<!\\d)0(?:${SEP}\\d){8,10}(?!\\d)`, "g"),
  // Any unbroken run of 8 or more digits
  /\d{8,}/g,
];

/** Arabic-Indic, Persian and full-width digits to 0-9. One character in, one out. */
function latinDigits(text) {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const zero = code >= 0xff10 ? 0xff10 : code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - zero);
  });
}

export function maskPersonalData(input) {
  let text = String(input ?? "").replace(INVISIBLE, "").replace(/＠/g, "@").replace(EMAIL, "[email removed]");
  for (const pattern of PHONES) {
    // Match on normalised digits, then cut the same span out of the original text.
    const normal = latinDigits(text);
    let out = "";
    let last = 0;
    for (const match of normal.matchAll(pattern)) {
      out += `${text.slice(last, match.index)}[phone removed]`;
      last = match.index + match[0].length;
    }
    text = out + text.slice(last);
  }
  return text;
}
