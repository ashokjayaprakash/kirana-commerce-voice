import { lostSale } from "./bill";
import { sql } from "./db";
import { itemTokens, tokenize } from "./words";

/** Missed asks (lost_sales rows) in the last `days` days: the one source for every count. */
export async function missedCounts(days = 7): Promise<Map<string, number>> {
  const rows = await sql`select sku, count(*)::int as n from lost_sales
    where sku is not null and created_at > now() - make_interval(days => ${days}) group by sku`;
  return new Map(rows.map((r: any) => [r.sku as string, r.n as number]));
}

export const normText = (t: string) => itemTokens(tokenize(t)).join(" ") || t.trim().toLowerCase();

export async function missedReport(days = 7) {
  const stocked = await sql`select l.sku, p.title, p.stock, count(*)::int as n, max(l.created_at) as "last"
    from lost_sales l join products p on p.sku = l.sku
    where l.created_at > now() - make_interval(days => ${days}) group by l.sku, p.title, p.stock
    order by n desc, p.title`;
  const raw = await sql`select text, created_at from lost_sales
    where sku is null and created_at > now() - make_interval(days => ${days})`;
  const m = new Map<string, { text: string; n: number; last: Date }>();
  for (const r of raw) {
    const k = normText(r.text);
    const e = m.get(k) ?? { text: k, n: 0, last: r.created_at };
    e.n++;
    if (r.created_at > e.last) e.last = r.created_at;
    m.set(k, e);
  }
  const notStocked = [...m.values()].sort((a, b) => b.n - a.n || a.text.localeCompare(b.text));
  return {
    stocked: stocked.map((r: any) => ({ sku: r.sku, title: r.title, n: r.n, last: r.last, out: Number(r.stock) <= 0 })),
    notStocked,
  };
}

/** Log a missed ask once: skip when the same sku (or, for no sku, the same normalised text) was logged in the last 3 minutes. */
export async function logMissed(text: string, sku: string | null, qty: number) {
  const recent = sku
    ? await sql`select 1 from lost_sales where sku = ${sku} and created_at > now() - interval '3 minutes' limit 1`
    : (await sql`select text from lost_sales where sku is null and created_at > now() - interval '3 minutes'`).filter(
        (r: any) => normText(r.text) === normText(text),
      );
  if (recent.length) return;
  await lostSale(text, sku, qty);
}
