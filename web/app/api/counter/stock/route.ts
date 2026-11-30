import { lostSale } from "@/lib/bill";
import { resolveItem } from "@/lib/resolve";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

/** The voice agent's check_stock (shopper only). An item the shop does not carry is logged as a missed ask here. */
export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const { resolution, matches, substitute, outOfStock, qty } = await resolveItem(q);
  if (resolution === "none" && !outOfStock && q.trim() && itemTokensOf(q)) {
    await lostSale(q, null, qty);
    return Response.json({ resolution, matches, substitute, notStocked: true });
  }
  return Response.json({ resolution, matches, substitute });
}

import { itemTokens, tokenize } from "@/lib/words";
const itemTokensOf = (q: string) => itemTokens(tokenize(q)).length > 0;
