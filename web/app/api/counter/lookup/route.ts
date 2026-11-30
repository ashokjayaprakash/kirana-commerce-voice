import { lookupMentions } from "@/lib/lookup";
import { logMissed } from "@/lib/missed";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

/** Facts for a whole shopper sentence (voice agent, before the LLM answers). Logs out-of-stock mentions once; never not-stocked. */
export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  const text = new URL(req.url).searchParams.get("text") ?? "";
  if (!text.trim()) return Response.json({ mentioned: [], candidates: [] });
  const res = await lookupMentions(text);
  for (const m of res.mentioned) if (!m.available) await logMissed(text, m.sku, 1);
  return Response.json(res);
}
