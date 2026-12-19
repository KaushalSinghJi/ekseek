// Detects attempts to share contact details in chat.
// The same rules run on the server (supabase/migrations/0002_chat_filter.sql),
// so the app check is only for instant feedback; the server is the real gate.

export type FilterResult = { blocked: false } | { blocked: true; reason: string };

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9',
  // Common Hindi/Hinglish digit words
  shunya: '0', ek: '1', teen: '3', char: '4', chaar: '4', paanch: '5', panch: '5',
  chhe: '6', che: '6', saat: '7', aath: '8', nau: '9',
};

// Devanagari and other Indic digits commonly typed on Indian keyboards.
const INDIC_DIGIT_RANGES = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

function normaliseDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    const base = INDIC_DIGIT_RANGES.find((b) => code >= b && code <= b + 9);
    out += base !== undefined ? String(code - base) : ch;
  }
  return out;
}

/** Replace spelled-out digits with numerals so "nine eight seven..." is caught. */
function spelledToDigits(text: string): string {
  return text.replace(/[a-z]+/gi, (w) => DIGIT_WORDS[w.toLowerCase()] ?? w);
}

/** Longest run of digits, ignoring spaces, dots, dashes, brackets and plus signs between them. */
export function longestDigitRun(text: string): number {
  const runs = text.match(/\d(?:[\s.\-()+_/]*\d)*/g) ?? [];
  return runs.reduce((max, r) => Math.max(max, r.replace(/\D/g, '').length), 0);
}

const SOCIAL = /\b(whats\s*app|watsapp|wa\.me|insta(gram)?|telegram|t\.me|snap(chat)?|facebook|fb\.com|signal\s*app|discord|(your|ur|my)\s*(phone|mobile|cell|contact)|(your|ur)\s*(number|no)|call\s*me\s*on|dm\s*me)\b/i;
const EMAIL = /[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\sat\s)\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z]{2,}/i;
const UPI = /[a-z0-9._-]{2,}@[a-z]{2,}\b/i;
const LINK = /\b(https?:\/\/|www\.)\S+/i;

export function checkMessage(raw: string): FilterResult {
  const text = normaliseDigits(raw);
  if (longestDigitRun(spelledToDigits(text)) >= 8) return { blocked: true, reason: 'A phone number' };
  if (EMAIL.test(text)) return { blocked: true, reason: 'An email address' };
  if (UPI.test(text)) return { blocked: true, reason: 'A UPI ID' };
  if (LINK.test(text)) return { blocked: true, reason: 'A link' };
  if (SOCIAL.test(text)) return { blocked: true, reason: 'Another app or contact detail' };
  return { blocked: false };
}
