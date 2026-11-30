import { getBill } from "@/lib/bill";
import { lookupMentions } from "@/lib/lookup";
import { logMissed } from "@/lib/missed";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

/** Facts for a whole shopper sentence (voice agent, before the LLM answers). Logs out-of-stock mentions once; never not-stocked. */
export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  const text = new URL(req.url).searchParams.get("text") ?? "";
  const b = await getBill();
  const bill = { lines: b.lines.map((l) => ({ title: l.title, qty: l.qty, lineTotal: l.lineTotal })), total: b.total, status: b.status };
  if (!text.trim()) return Response.json({ mentioned: [], candidates: [], bill });
  const res = await lookupMentions(text);
  for (const m of res.mentioned) if (!m.available) await logMissed(text, m.sku, 1);
  return Response.json({ ...res, bill });
}
