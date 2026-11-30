import { payBill } from "@/lib/bill";
import { denied, putSetting } from "../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const r = await payBill();
  await putSetting("counter_lowstock", r.lowStock);
  return Response.json(r);
}
