/**
 * Matching between the text on the page and the raw values data arrived as.
 * A match always names how the value was changed on the way, so the panel can say it.
 */

export interface Match {
  transform?: string;
  /** Position inside the normalised shown text. */
  start: number;
  end: number;
  /** 0 is a direct match, 1 lost or changed something on the way. */
  tier: 0 | 1;
  /** True when the value is so common that a match proves nothing by itself. */
  weak: boolean;
  /** True for a number of one or two digits, such as 14, 50% or 0.5. Counts and percentages hit those by accident. */
  short?: boolean;
}

export const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function matchValue(shown: string, raw: unknown, locales?: string[]): { transform?: string } | null {
  const m = createMatcher(shown, locales)(raw);
  return m && (m.transform ? { transform: m.transform } : {});
}

const isWord = (ch: string | undefined): boolean => !!ch && /[\p{L}\p{N}_]/u.test(ch);
/** Scripts written without spaces, where a word boundary can't be asked for. */
const isUnspaced = (ch: string): boolean =>
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(ch);

export function findWhole(text: string, part: string): number {
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1)) {
    const first = part[0]!, last = part[part.length - 1]!;
    const openLeft = !isWord(first) || isUnspaced(first) || !isWord(text[i - 1]);
    const openRight = !isWord(last) || isUnspaced(last) || !isWord(text[i + part.length]);
    if (openLeft && openRight) return i;
  }
  return -1;
}

// ---- numbers ----------------------------------------------------------------

interface NumberToken {
  start: number;
  end: number;
  readings: { value: number; decimals: number }[];
  percent: boolean;
  currency: boolean;
  digits: number;
}

const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0x1040, 0x17e0, 0xff10];
const NON_ASCII_DIGIT = /[٠-٩۰-۹०-९০-৯੦-੯૦-૯௦-௯౦-౯೦-೯൦-൯๐-๙໐-໙၀-၉០-៩０-９٫٬]/g;

/** Rewrites every decimal digit as ASCII without moving any character. */
function asciiDigits(text: string): string {
  return text.replace(NON_ASCII_DIGIT, (ch) => {
    if (ch === '٫') return '.';
    if (ch === '٬') return ',';
    const cp = ch.charCodeAt(0);
    const zero = ZEROS.find((z) => cp >= z && cp < z + 10);
    return zero === undefined ? ch : String(cp - zero);
  });
}

const DATE_OR_TIME = /\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?|\d{1,4}([/.])\d{1,2}\1\d{1,4}(?![\d,])|\d{1,2}:\d{2}(?::\d{2})?/g;
const NUMBER = /\d+(?:[.,'’\u00a0\u202f]\d+)*/g;
const SPACE_GROUPED = /\d{1,3}(?: \d{3})+(?:[.,]\d+)?(?!\d)/g;
const CURRENCY_WORD = /(?:^|[^\p{L}])(?:Rs|PKR|INR|USD|EUR|GBP|CAD|AUD|CHF|JPY|CNY|kr|US|CA|AU)$/iu;

function readings(token: string): { value: number; decimals: number }[] {
  const seps = token.match(/\D/g) ?? [];
  const groups = token.split(/\D/);
  const join = (g: string[]) => Number(g.join(''));
  const grouped = (g: string[], s: string[]): boolean =>
    s.length === 0 ||
    (s.every((c) => c === s[0]) && g[0]!.length <= 3 && g[g.length - 1]!.length === 3 &&
      (g.slice(1).every((x) => x.length === 3) || (s[0] === ',' && g.slice(1, -1).every((x) => x.length === 2))));
  const out: { value: number; decimals: number }[] = [];
  if (grouped(groups, seps)) out.push({ value: join(groups), decimals: 0 });
  const point = seps[seps.length - 1];
  if (point === '.' || point === ',') {
    const whole = groups.slice(0, -1), wholeSeps = seps.slice(0, -1), fraction = groups[groups.length - 1]!;
    if (!wholeSeps.includes(point) && grouped(whole, wholeSeps))
      out.push({ value: Number(`${whole.join('')}.${fraction}`), decimals: fraction.length });
  }
  return out;
}

function numberTokens(text: string): NumberToken[] {
  const ascii = asciiDigits(text);
  const masked = ascii.replace(DATE_OR_TIME, (m) => '\u0000'.repeat(m.length));
  const tokens: NumberToken[] = [];
  for (const pattern of [NUMBER, SPACE_GROUPED]) {
    for (const m of masked.matchAll(pattern)) {
      const start = m.index, end = start + m[0].length;
      const before = masked.slice(Math.max(0, start - 8), start), after = masked.slice(end, end + 6);
      const currencyWord = CURRENCY_WORD.test(before);
      if (/[\p{L}_]$/u.test(before) && !currencyWord) continue;
      // "1.2k" is not 1.2, and "42abcd" is an identifier. A separate "m" is far more often metres than millions.
      if (/^(?:\s?[kbt]|m)(?!\p{L})/iu.test(after) || /^\p{L}{4}/u.test(after) || /^_/.test(after)) continue;
      const negative = /(?:^|[\s(])[-−]\s?\p{Sc}?\s?$/u.test(before);
      tokens.push({
        start, end, digits: m[0].replace(/\D/g, '').length,
        readings: readings(m[0]).map((r) => (negative ? { ...r, value: -r.value } : r)),
        percent: /^\s?[%٪]/.test(after),
        currency: currencyWord || /\p{Sc}\s?$/u.test(before) || /^\s?(?:\p{Sc}|(?:Rs|PKR|INR|USD|EUR|GBP|CAD|AUD|CHF|JPY|CNY|kr)\b)/u.test(after),
      });
    }
  }
  return tokens;
}

const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const roundsTo = (exact: number, shown: number, decimals: number): boolean =>
  Math.abs(exact - shown) <= 0.5 * 10 ** -decimals + 1e-9;

function matchNumber(tokens: NumberToken[], raw: number): Match | null {
  if (!Number.isFinite(raw)) return null;
  let best: Match | null = null;
  const short = String(Math.abs(raw)).replace(/\D|^[0.]+/g, '').replace(/0+$/, '').length < 3;
  const compare = (t: NumberToken, r: NumberToken['readings'][number], raw: number): { transform?: string; tier: 0 | 1 } | null =>
    same(r.value, raw) ? { tier: 0 }
    : t.percent && raw !== 0 && Math.abs(raw) <= 1 && roundsTo(raw * 100, r.value, r.decimals) ? { transform: 'fraction × 100 as percent', tier: 0 }
    : Number.isInteger(raw) && raw !== 0 && same(raw / 100, r.value) && (r.decimals === 2 || t.currency) ? { transform: 'cents ÷ 100', tier: 0 }
    : !Number.isInteger(raw) && !t.percent && roundsTo(raw, r.value, r.decimals)
      ? { transform: r.decimals ? `rounded to ${r.decimals} decimal${r.decimals === 1 ? '' : 's'}` : 'rounded to a whole number', tier: 1 } : null;
  for (const t of tokens) {
    for (const r of t.readings) {
      let found = compare(t, r, raw), turned = false;
      if (!found && raw !== 0 && (!short || t.currency || t.percent) && (found = compare(t, r, -raw))) {
        turned = true;
        found = { transform: [found.transform, raw < 0 ? 'shown without its minus sign' : 'shown with a minus sign'].filter(Boolean).join(', '), tier: 1 };
      }
      if (found && (!best || found.tier < best.tier))
        best = { ...found, start: t.start, end: t.end, weak: t.digits < 2 || raw === 0 || raw === 1 || (turned && short), ...(short && !t.currency ? { short } : {}) };
    }
  }
  return best;
}

// ---- dates ------------------------------------------------------------------

const ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const FORMATS: Intl.DateTimeFormatOptions[] = [
  { dateStyle: 'full', timeStyle: 'short' }, { dateStyle: 'long', timeStyle: 'short' },
  { dateStyle: 'medium', timeStyle: 'medium' }, { dateStyle: 'medium', timeStyle: 'short' },
  { dateStyle: 'short', timeStyle: 'medium' }, { dateStyle: 'short', timeStyle: 'short' },
  { dateStyle: 'full' }, { dateStyle: 'long' }, { dateStyle: 'medium' }, { dateStyle: 'short' },
  { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' },
  { year: 'numeric', month: 'numeric', day: 'numeric' }, { year: 'numeric', month: '2-digit', day: '2-digit' },
  { weekday: 'short', month: 'short', day: 'numeric' }, { weekday: 'long', month: 'long', day: 'numeric' },
  { month: 'long', day: 'numeric' }, { month: 'short', day: 'numeric' },
  { month: 'long', year: 'numeric' }, { month: 'short', year: 'numeric' },
  { timeStyle: 'medium' }, { timeStyle: 'short' },
];
const formatters = new Map<string, Intl.DateTimeFormat[]>();

function formattersFor(locale: string): Intl.DateTimeFormat[] {
  let list = formatters.get(locale);
  if (!list) {
    list = [];
    for (const timeZone of [undefined, 'UTC'])
      for (const options of FORMATS) {
        try { list.push(new Intl.DateTimeFormat(locale, { ...options, timeZone })); } catch { /* unknown locale */ }
      }
    formatters.set(locale, list);
  }
  return list;
}

function matchDate(text: string, numbers: Set<number>, raw: string, locales: string[]): Match | null {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  const parts = [date.getDate(), date.getUTCDate(), date.getFullYear(), date.getFullYear() % 100, date.getMinutes()];
  if (!parts.some((p) => numbers.has(p))) return null;
  let best: Match | null = null;
  const offer = (s: string) => {
    if (s.length < 4 || (best && s.length <= best.end - best.start)) return;
    const start = findWhole(text, s);
    if (start >= 0) best = { transform: 'date formatted', start, end: start + s.length, tier: 1, weak: false };
  };
  offer(raw.slice(0, 10));
  for (const locale of locales) for (const f of formattersFor(locale)) offer(normalise(f.format(date)));
  return best;
}

// ---- everything -------------------------------------------------------------

export type Matcher = (raw: unknown) => Match | null;

export function createMatcher(shown: string, locales: string[] = ['en-US', 'en-GB']): Matcher {
  const text = normalise(shown);
  const lower = text.toLowerCase();
  const tokens = numberTokens(text);
  const allNumbers = new Set((asciiDigits(text).match(/\d+/g) ?? []).map(Number));
  const whole = (transform?: string, weak = false): Match => ({ transform, start: 0, end: text.length, tier: 0, weak });

  return (raw) => {
    if (!text) return null;
    if (typeof raw === 'number') return matchNumber(tokens, raw);
    if (typeof raw === 'boolean' || raw === null) return text === String(raw) ? whole(undefined, true) : null;
    if (typeof raw !== 'string') return null;
    const value = normalise(raw);
    if (!value) return null;
    if (value === text) return whole(undefined, value.length < 2);
    if (allNumbers.size && /^-?\d[\d.]*$/.test(value) && !Number.isNaN(Number(value))) return matchNumber(tokens, Number(value));
    if (allNumbers.size && ISO.test(value)) return matchDate(text, allNumbers, value, locales);
    const cut = /(?:…|\.{3})[^\p{L}\p{N}]*$/u.exec(text);
    if (cut) {
      const start = /[\p{L}\p{N}]/u.exec(text)?.index ?? 0, kept = text.slice(start, cut.index).trimEnd();
      if (kept.length >= 10 && value.length > kept.length && value.startsWith(kept))
        return { transform: 'cut short', start, end: start + kept.length, tier: 0, weak: false };
    }
    if (value.length > text.length) return null;
    const lowerValue = value.toLowerCase();
    if (lowerValue === lower) return whole('letter case changed', value.length < 2);
    if ([...value].length < 3) return null;
    let start = findWhole(text, value);
    if (start >= 0) return { transform: 'inside longer text', start, end: start + value.length, tier: 0, weak: false };
    start = lower.length === text.length ? findWhole(lower, lowerValue) : -1;
    return start < 0 ? null
      : { transform: 'inside longer text, letter case changed', start, end: start + value.length, tier: 0, weak: false };
  };
}
