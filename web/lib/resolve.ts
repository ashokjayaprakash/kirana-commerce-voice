import { sql } from "./db";
import { itemTokens, nameTokens, normalise, parseQty, tokenize } from "./words";

export type Match = { sku: string; title: string; price: number; stock: number; unit: string | null };
export type Resolution = {
  resolution: "one" | "many" | "none";
  matches: Match[];
  substitute?: Match;
  qty: number;
  /** the wanted item is out of stock (matches[0] is it) */
  outOfStock?: Match;
};

const MAX_OPTIONS = 3;

function jaroWinkler(a: string, b: string) {
  if (a === b) return 1;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false), bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++)
    for (let j = Math.max(0, i - range); j <= Math.min(b.length - 1, i + range); j++)
      if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) if (am[i]) { while (!bm[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const j = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let p = 0;
  while (p < 4 && a[p] === b[p]) p++;
  return j + p * 0.1 * (1 - j);
}

export function tokenScore(q: string, words: string[]) {
  let best = 0;
  for (const w of words) {
    if (q === w) return 1;
    if (q.length >= 4 && w.length >= 4) best = Math.max(best, jaroWinkler(q, w) >= 0.9 ? jaroWinkler(q, w) : 0);
  }
  return best;
}

/** anyStock: owner lookup, every top-scored match whether or not it is in stock (no substitute). */
export async function resolveItem(text: string, opts: { anyStock?: boolean } = {}): Promise<Resolution> {
  const tokens = tokenize(text);
  const qty = parseQty(tokens);
  const q = itemTokens(tokens).map(normalise).filter((t) => t.length >= 3);
  if (!q.length) return { resolution: "none", matches: [], qty };

  const rows = await sql`select sku, title, group_name, price::float as price, stock, unit, aliases from products`;
  const scored = rows
    .map((r) => {
      const words = [r.title, ...(r.aliases as string[])].flatMap((s) => tokenize(s)).map(normalise);
      const score = q.reduce((s, t) => s + tokenScore(t, words), 0) / q.length;
      return { r, score };
    })
    .filter((x) => x.score >= 0.9)
    .sort((a, b) => b.score - a.score || b.r.stock - a.r.stock);
  if (!scored.length) return { resolution: "none", matches: [], qty };

  const toMatch = (r: any): Match => ({ sku: r.sku, title: r.title, price: r.price, stock: r.stock, unit: r.unit });
  const top = scored.filter((x) => x.score >= scored[0].score - 0.001);
  if (opts.anyStock) {
    const all = top.slice(0, MAX_OPTIONS).map((x) => toMatch(x.r));
    return { resolution: all.length > 1 ? "many" : "one", matches: all, qty };
  }
  const inStock = top.filter((x) => x.r.stock > 0);

  if (inStock.length === 1) return { resolution: "one", matches: [toMatch(inStock[0].r)], qty };
  if (inStock.length > 1) return { resolution: "many", matches: inStock.slice(0, MAX_OPTIONS).map((x) => toMatch(x.r)), qty };

  // wanted item(s) out of stock: offer an in-stock item of the same group
  const want = top[0].r;
  const subs = want.group_name
    ? await sql`select sku, title, price::float as price, stock, unit from products
        where group_name = ${want.group_name} and stock > 0 and sku <> ${want.sku} order by stock desc limit 1`
    : [];
  return {
    resolution: "none",
    matches: [toMatch(want)],
    outOfStock: toMatch(want),
    substitute: subs[0] ? toMatch(subs[0]) : undefined,
    qty,
  };
}

/** Catalog products sharing a 4+ letter name token with the text (same per-token score as resolveItem): top 3, best first. */
export async function nearMatches(text: string): Promise<Match[]> {
  const q = nameTokens(text);
  if (!q.length) return [];
  const rows = await sql`select sku, title, price::float as price, stock, unit, aliases from products`;
  return rows
    .map((r) => {
      const words = [r.title, ...(r.aliases as string[])].flatMap((s) => tokenize(s)).map(normalise);
      return { r, hits: q.filter((t) => tokenScore(t, words) >= 0.9).length };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.r.stock - a.r.stock)
    .slice(0, MAX_OPTIONS)
    .map((x) => ({ sku: x.r.sku, title: x.r.title, price: x.r.price, stock: x.r.stock, unit: x.r.unit }));
}

export type Found =
  | { kind: "one"; match: Match }
  | { kind: "many"; matches: Match[] }
  | { kind: "out"; item: Match; substitute?: Match }
  | { kind: "none"; item: string };

/** The one name -> product rule for tools: use sku only if it exists, else resolve the spoken name (shopper rules, or owner rules with anyStock). */
export async function findProduct(b: { sku?: unknown; item?: unknown }, opts: { anyStock?: boolean } = {}): Promise<Found> {
  const sku = b.sku ? String(b.sku) : "";
  if (sku) {
    const [p] = await sql`select sku, title, price::float as price, stock, unit from products where sku = ${sku}`;
    if (p) return { kind: "one", match: p as Match };
  }
  const item = String(b.item ?? "").trim();
  if (!item) return { kind: "none", item };
  const r = await resolveItem(item, opts);
  if (r.outOfStock) return { kind: "out", item: r.outOfStock, substitute: r.substitute };
  if (r.matches.length === 0) return { kind: "none", item };
  if (r.matches.length > 1) return { kind: "many", matches: r.matches };
  return { kind: "one", match: r.matches[0] };
}
