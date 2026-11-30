import { setLine } from "@/lib/bill";
import { denied } from "../../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const { sku, qty } = await req.json();
  try {
    return Response.json(await setLine(String(sku), Number(qty)));
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 400 });
  }
}
