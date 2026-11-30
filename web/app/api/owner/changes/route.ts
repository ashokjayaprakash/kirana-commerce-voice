import { ensureDb } from "@/lib/ensure-db";
import { addRestock, addStock, getChanges, getPhase, setPrice } from "@/lib/owner";
import { resolveItem } from "@/lib/resolve";
import { sql } from "@/lib/db";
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
      if (sku && !(await sql`select 1 from products where sku = ${sku}`).length) sku = "";
      if (!sku) {
        const item = String(b.item ?? "").trim();
        if (!item) return Response.json({ error: "Give an item name" }, { status: 400 });
        const r = await resolveItem(item, { anyStock: true });
        if (r.matches.length === 0) return Response.json({ error: `No item found for ${item}` });
        if (r.matches.length > 1)
          return Response.json({
            ask: "Several matches: read the options to the owner, ask which one, then call again with the full title",
            matches: r.matches.map((m) => ({ sku: m.sku, title: m.title, stock: m.stock, price: m.price })),
          });
        sku = r.matches[0].sku;
      }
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
