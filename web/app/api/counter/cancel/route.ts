import { cancelBill } from "@/lib/bill";
import { denied } from "../_util";

export async function POST(req: Request) {
  return denied(req) ?? Response.json(await cancelBill());
}
