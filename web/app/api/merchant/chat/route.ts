import { sql } from "@/lib/db";
import { merchantAgent } from "@/lib/restock/distributors";
import { llm } from "@/lib/restock/llm";

export const dynamic = "force-dynamic";

/** Owner chat: the model answers from a live data snapshot (no tool loop). */
export async function POST(req: Request) {
  const { text } = await req.json().catch(() => ({ text: "" }));
  if (!process.env.SARVAM_API_KEY) return Response.json({ reply: "key not set" });
  const stock = await sql`select title, stock, avg_daily_sales::float as avg, (select count(*)::int from lost_sales l where l.sku = products.sku and l.created_at > now() - interval '7 days') as missed_asks_week from products order by stock / nullif(avg_daily_sales,0) limit 12`;
  const runs = await sql`select id, status, view->'summary' as summary from restock_runs order by id desc limit 1`;
  const msgs = await sql`select channel, role, text from messages order by id desc limit 8`;
  const ctx = JSON.stringify({ stock, lastRun: runs[0] ?? null, recentDistributorMessages: msgs });
  const reply = await llm(merchantAgent.chat.instructions, `Data: ${ctx}\n\nOwner: ${text}`, 8000);
  return Response.json({ reply: reply ?? "I could not reach the language model. Try again." });
}
