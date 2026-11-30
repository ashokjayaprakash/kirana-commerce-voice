import { catalog, shop } from "./shop";

export const NUMBER_WORDS: Record<string, number> = {
  onnu: 1, oru: 1, ondru: 1, one: 1, rendu: 2, irandu: 2, two: 2, moonu: 3, moondru: 3, three: 3,
  naalu: 4, naangu: 4, four: 4, anju: 5, ainthu: 5, five: 5, aaru: 6, six: 6, ezhu: 7, seven: 7,
  ettu: 8, eight: 8, onbadhu: 9, nine: 9, pathu: 10, ten: 10, arai: 0.5, kaal: 0.25,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
};
export const UNIT_WORDS = new Set(["kilo", "kg", "kilogram", "litre", "liter", "l", "packet", "pack", "packets", "ml", "g", "gram"]);

export const tokenize = (s: string) =>
  s.toLowerCase().split(/[^\p{L}\p{M}\p{N}.]+/u).filter(Boolean);

const FILLER = new Set(catalog.fillerWords.map((w) => w.toLowerCase()));
const YES = new Set(shop.voice.yesWords.map((w) => w.toLowerCase()));
const REMOVE = new Set(shop.voice.removeWords.map((w) => w.toLowerCase()));
const BILL = shop.voice.billWords.map((w) => w.toLowerCase());

export const isFiller = (t: string) => FILLER.has(t);
export const isYes = (t: string) => YES.has(t);
export const isRemove = (t: string) => REMOVE.has(t);
export const hasBillWord = (text: string) => BILL.some((w) => text.toLowerCase().includes(w));
export const isPayWord = (t: string) => t === "paid" || t === "pay";

/** First quantity in the tokens (digits or Tamil/Tanglish number word); whole number, at least 1. */
export function parseQty(tokens: string[]): number {
  for (const t of tokens) {
    const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NUMBER_WORDS[t];
    if (n !== undefined) return Math.max(1, Math.round(n));
  }
  return 1;
}

/** Tokens that describe the item (numbers, units, filler, yes/remove words dropped). */
export const itemTokens = (tokens: string[]) =>
  tokens.filter((t) => !(t in NUMBER_WORDS) && !/^\d+(\.\d+)?$/.test(t) && !UNIT_WORDS.has(t) && !FILLER.has(t) && !YES.has(t) && !REMOVE.has(t));

export const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** Spoken-spelling tolerant form of a token: w->v, ph->f, aa->a, ee->i, oo->u, repeated letters collapsed. */
export const normalise = (t: string) =>
  t.toLowerCase().replace(/w/g, "v").replace(/ph/g, "f").replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u").replace(/([a-z])\1+/g, "$1");

/** Normalised item tokens of 4+ letters, without bill words: what a partial catalog match may be based on. */
export function nameTokens(text: string): string[] {
  const bill = (t: string) => BILL.some((w) => w.split(/\s+/).includes(t));
  return itemTokens(tokenize(text)).filter((t) => !bill(t)).map(normalise).filter((t) => t.length >= 4);
}

/** True when the text names something: an item token of 3+ letters (normalised) that is not a yes/no/filler/remove/bill word. */
export function hasItemWord(text: string): boolean {
  const bill = (t: string) => BILL.some((w) => w.split(/\s+/).includes(t));
  return itemTokens(tokenize(text)).some((t) => normalise(t).length >= 3 && !bill(t));
}
