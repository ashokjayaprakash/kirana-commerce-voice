import { startCheckout } from "@/lib/bill";
import { upiFor } from "@/lib/upi";
import { denied } from "../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const bill = await startCheckout();
  if (!bill) return Response.json({ error: "bill is empty" }, { status: 400 });
  return Response.json({ bill, upi: await upiFor(bill.id, bill.total) });
}
