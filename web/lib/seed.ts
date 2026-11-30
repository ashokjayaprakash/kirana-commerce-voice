import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "./db";
import { catalog, shop } from "./shop";

// Schema location: repo root in dev, /app/db in Docker (SCHEMA_PATH overrides).
function schemaSql() {
  const candidates = [process.env.SCHEMA_PATH, join(process.cwd(), "../db/schema.sql"), join(process.cwd(), "db/schema.sql")];
  for (const p of candidates) {
    if (!p) continue;
    try {
      return readFileSync(p, "utf8");
    } catch {}
  }
  throw new Error("db/schema.sql not found");
}

export async function applySchema() {
  await sql.unsafe(schemaSql());
}

async function loadProducts() {
  for (const p of catalog.products) {
    for (const v of p.variants as any[]) {
      const avg = v.avgDailySales ?? 1;
      const aliases = [...(p.aliases ?? []), ...(p.group ? [p.group] : [])];
      await sql`
        insert into products (sku, title, group_name, category, price, unit, stock, min_stock, avg_daily_sales,
          reorder_qty, purchase_prices, aliases, lost_sales_week)
        values (${v.sku}, ${p.title}, ${p.group ?? null}, ${p.category ?? null}, ${v.price}, ${v.title ?? null},
          ${v.stock ?? 0}, ${Math.max(Math.ceil(avg * 3), 5)}, ${avg}, ${v.reorderQty ?? 10},
          ${sql.json(v.purchasePrices ?? [])}, ${sql.json(aliases)}, ${v.lostSalesThisWeek ?? 0})
        on conflict (sku) do update set title = excluded.title, price = excluded.price`;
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
