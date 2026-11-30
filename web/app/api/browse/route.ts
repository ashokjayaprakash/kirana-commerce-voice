import { sql } from "@/lib/db";
import { ensureDb } from "@/lib/ensure-db";
import { denied } from "../counter/_util";

export const dynamic = "force-dynamic";

/** Stock table rows and today's paid bills for the /browse page. */
export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const products = await sql`select sku, title, unit, price::float as price, stock, min_stock as "minStock",
    avg_daily_sales::float as "avgDaily" from products order by title`;
  const bills = await sql`select b.id, b.paid_at as "paidAt", b.total::float as total,
    coalesce(string_agg(l.title || ' x' || l.qty, ', ' order by l.sku), '') as items
    from bills b left join bill_lines l on l.bill_id = b.id
    where b.status = 'paid' and b.paid_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    group by b.id order by b.paid_at desc`;
  return Response.json({ products, bills });
}
