import { lostSale } from "@/lib/bill";
import { denied } from "../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const { text, sku, qty } = await req.json();
  await lostSale(String(text ?? ""), sku ?? null, Number(qty) || 1);
  return Response.json({ ok: true });
}
