import { sql } from "./db";
import { tokenScore } from "./resolve";
import { itemTokens, normalise, tokenize } from "./words";

export type Fact = { sku: string; title: string; price: number };
export type Mentioned = Fact & { available: boolean; substitute?: Fact };

/** Words that appear in many titles or name a kind of thing, never a product by themselves. */
const GENERIC = new Set(["atta", "oil", "rice", "tea", "dal", "kg", "packet", "powder", "gold", "sunflower", "biscuit", "biscuits", "sweet", "soap", "arisi", "milk", "paal"].map(normalise));
const MAX_CANDIDATES = 3;

/** Catalog products MENTIONED in a whole sentence: a distinctive (brand / name) word of the product matches a word spoken. */
export async function lookupMentions(text: string) {
  const spoken = itemTokens(tokenize(text)).map(normalise);
  const rows = await sql`select sku, title, group_name, price::float as price, stock, aliases from products`;
  const prods = rows.map((r: any) => ({
    r,
    words: [...new Set([r.title, ...(r.aliases as string[])].flatMap((s: string) => tokenize(s)).map(normalise))],
  }));
  const share = new Map<string, number>();
  for (const p of prods) for (const w of p.words) share.set(w, (share.get(w) ?? 0) + 1);
  const isGeneric = (w: string) => GENERIC.has(w) || (share.get(w) ?? 0) >= 3;

  const mentioned: Mentioned[] = [];
  const candidates: Fact[] = [];
  for (const p of prods) {
    const distinctive = p.words.filter((w) => w.length >= 4 && !isGeneric(w));
    const generic = p.words.filter(isGeneric);
    const fact = { sku: p.r.sku, title: p.r.title, price: p.r.price };
    if (spoken.some((t) => t.length >= 4 && tokenScore(t, distinctive) >= 0.9)) {
      const available = Number(p.r.stock) > 0;
      const m: Mentioned = { ...fact, available };
      if (!available && p.r.group_name) {
        const [s] = await sql`select sku, title, price::float as price from products
          where group_name = ${p.r.group_name} and stock > 0 and sku <> ${p.r.sku} order by stock desc limit 1`;
        if (s) m.substitute = { sku: s.sku, title: s.title, price: s.price };
      }
      mentioned.push(m);
    } else if (Number(p.r.stock) > 0 && spoken.some((t) => generic.includes(t))) candidates.push(fact);
  }
  return { mentioned, candidates: mentioned.length ? [] : candidates.slice(0, MAX_CANDIDATES) };
}
