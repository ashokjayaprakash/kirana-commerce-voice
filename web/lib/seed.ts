import { sql } from "./db";
import { schemaSql } from "./schema";
import { catalog, shop } from "./shop";

export async function applySchema() {
  await sql.unsafe(schemaSql);
}

async function loadProducts() {
  for (const p of catalog.products) {
    for (const v of p.variants as any[]) {
      const avg = v.avgDailySales ?? 1;
      const aliases = [...(p.aliases ?? []), ...(p.group ? [p.group] : [])];
      await sql`
        insert into products (sku, title, group_name, category, price, unit, stock, min_stock, avg_daily_sales,
          reorder_qty, purchase_prices, aliases)
        values (${v.sku}, ${p.title}, ${p.group ?? null}, ${p.category ?? null}, ${v.price}, ${v.title ?? null},
          ${v.stock ?? 0}, ${Math.max(Math.ceil(avg * 3), 5)}, ${avg}, ${v.reorderQty ?? 10},
          ${sql.json(v.purchasePrices ?? [])}, ${sql.json(aliases)})
        on conflict (sku) do update set title = excluded.title, price = excluded.price`;
      // last week's missed asks, spread over the last 7 days
      for (let i = 0; i < (v.lostSalesThisWeek ?? 0); i++) {
        const at = new Date(Date.now() - (2 + ((i * 23 + v.sku.length * 7) % 160)) * 3600_000);
        await sql`insert into lost_sales (sku, text, qty, created_at) values (${v.sku}, ${p.title}, 1, ${at})`;
      }
    }
  }
}

async function loadSettings() {
  const r = shop.restock;
  const rows: Record<string, unknown> = {
    mandate: r.mandate,
    reorderDays: r.reorderDays,
    trendBandPct: r.trendBandPct,
    negotiation: r.negotiation,
  };
  for (const [key, value] of Object.entries(rows)) {
    await sql`insert into settings (key, value) values (${key}, ${sql.json(value as any)})
      on conflict (key) do update set value = excluded.value`;
  }
}

/** Full reset: schema, products back to catalog stock, default settings, all activity cleared. */
export async function seed() {
  await applySchema();
  await sql`truncate bills, bill_lines, lost_sales, restock_runs, purchase_orders, messages, tool_log restart identity`;
  await sql`truncate owner_changes restart identity`;
  await sql`delete from settings where key in ('owner_card', 'owner_phase', 'owner_saved', 'owner_pending', 'counter_lowstock', 'counter_pending')`;
  await sql`truncate products`;
  await loadProducts();
  await loadSettings();
}

/** Container start: apply schema, seed only when products is empty. */
export async function seedIfEmpty() {
  await applySchema();
  const [{ n }] = await sql`select count(*)::int as n from products`;
  if (n === 0) await seed();
  return n === 0;
}
