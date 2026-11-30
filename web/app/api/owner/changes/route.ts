import { ensureDb } from "@/lib/ensure-db";
import { addRestock, addStock, getChanges, getPhase, setPrice } from "@/lib/owner";
import { findProduct } from "@/lib/resolve";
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
    let sku = b.sku ? String(b.sku) : "";
    if (b.kind === "stock" || b.kind === "price") {
      const f = await findProduct(b, { anyStock: true });
      if (f.kind === "none") return Response.json(f.item ? { error: `No item found for ${f.item}` } : { error: "Give an item name" }, f.item ? undefined : { status: 400 });
      if (f.kind === "many")
        return Response.json({
          ask: "Several matches: read the options to the owner, ask which one, then call again with the full title",
          matches: f.matches.map((m) => ({ sku: m.sku, title: m.title, stock: m.stock, price: m.price })),
        });
      if (f.kind === "one") sku = f.match.sku;
    }
    if (b.kind === "stock") await addStock(sku, Math.round(Number(b.qty)));
    else if (b.kind === "price") await setPrice(sku, Number(b.price));
    else if (b.kind === "restock") nothing = !(await addRestock(new URL(req.url).origin));
    else return Response.json({ error: "kind must be stock, price or restock" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  return Response.json({ changes: await getChanges(), phase: await getPhase(), ...(nothing ? { nothing } : {}) });
}
