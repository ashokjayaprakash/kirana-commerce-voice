import { addLine, setLine } from "@/lib/bill";
import { findProduct } from "@/lib/resolve";
import { denied } from "../../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const b = await req.json();
  const qty = Number(b.qty);
  const write = b.mode === "add" ? addLine : setLine;
  try {
    const f = await findProduct(b);
    if (f.kind === "none") return Response.json(f.item ? { error: `No item found for ${f.item}` } : { error: "Say which item" });
    if (f.kind === "out")
      return Response.json({
        error: `${f.item.title} is not available`,
        ...(f.substitute ? { substitute: { title: f.substitute.title, price: f.substitute.price } } : {}),
      });
    if (f.kind === "many")
      return Response.json({ ask: "Several matches: ask which one", matches: f.matches.map((m) => ({ title: m.title, price: m.price })) });
    const sku = f.match.sku;
    return Response.json(await write(sku, qty));
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 400 });
  }
}
