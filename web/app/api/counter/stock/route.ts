import { logMissed } from "@/lib/missed";
import { nearMatches, resolveItem } from "@/lib/resolve";
import { hasItemWord } from "@/lib/words";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

/** The voice agent's check_stock (shopper only). Missed asks (out of stock, not carried) are logged here, once per ask. */
export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const { resolution, matches, substitute, outOfStock, qty } = await resolveItem(q);
  if (outOfStock) {
    await logMissed(q, outOfStock.sku, qty);
  } else if (resolution === "none" && q.trim() && hasItemWord(q)) {
    const near = await nearMatches(q);
    if (near.length) return Response.json({ resolution, matches, nearMatches: near });
    await logMissed(q, null, qty);
    return Response.json({ resolution, matches, substitute, notStocked: true });
  }
  return Response.json({ resolution, matches, substitute });
}
