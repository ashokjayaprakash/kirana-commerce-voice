import { ensureDb } from "@/lib/ensure-db";
import { addRestock, addStock, getChanges, getPhase, setPrice } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const b = await req.json();
  let nothing = false;
  try {
    if (b.kind === "stock") await addStock(String(b.sku), Math.round(Number(b.qty)));
    else if (b.kind === "price") await setPrice(String(b.sku), Number(b.price));
    else if (b.kind === "restock") nothing = !(await addRestock(new URL(req.url).origin));
    else return Response.json({ error: "kind must be stock, price or restock" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  return Response.json({ changes: await getChanges(), phase: await getPhase(), ...(nothing ? { nothing } : {}) });
}
