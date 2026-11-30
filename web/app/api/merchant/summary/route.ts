import { sql } from "@/lib/db";
import { spentInPeriod } from "@/lib/restock/engine";
import { getSettings } from "@/lib/restock/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSettings();
  const [sales] = await sql`select coalesce(sum(total),0)::float as sales, count(*)::int as bills from bills
    where status = 'paid' and paid_at >= date_trunc('day', now())`;
  const [missed] = await sql`select count(*)::int as n from lost_sales where created_at > now() - interval '7 days'`; // same rows as missedCounts
  const low = await sql`select sku, title, stock, avg_daily_sales::float as avg, (stock / nullif(avg_daily_sales, 0))::float as days_left
    from products where avg_daily_sales > 0 and stock / avg_daily_sales < ${s.reorderDays} order by days_left`;
  const used = await spentInPeriod(s.periodDays);
  return Response.json({
    salesToday: sales.sales,
    bills: sales.bills,
    missedAsks: missed.n,
    low: low.map((r: any) => ({ sku: r.sku, title: r.title, stock: Number(r.stock), daysLeft: Math.round(r.days_left * 10) / 10 })),
    spending: { used, limit: s.limit, periodDays: s.periodDays },
  });
}
