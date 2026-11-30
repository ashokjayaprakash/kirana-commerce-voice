import { sql } from "@/lib/db";
import { ensureDb } from "@/lib/ensure-db";
import { getBill } from "@/lib/bill";
import { upiFor } from "@/lib/upi";
import { denied, getSetting } from "../_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  const bill = await getBill();
  const upi = bill.status === "checkout" ? await upiFor(bill.id, bill.total) : undefined;
  const lowStock = (await getSetting<unknown[]>("counter_lowstock")) ?? [];
  const [lp] = await sql`select id, total::float as total, paid_at as "paidAt" from bills
    where status = 'paid' order by paid_at desc, id desc limit 1`;
  const lastPaid = lp ? { id: lp.id as number, total: lp.total as number, paidAt: lp.paidAt as string } : null;
  const messages = await sql`select id, role, text, created_at as "createdAt" from messages
    where channel = 'counter' and id > ${since} order by id`;
  return Response.json({ bill, upi, lowStock, lastPaid, messages });
}
