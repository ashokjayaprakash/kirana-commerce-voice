import { getBill } from "@/lib/bill";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return denied(req) ?? Response.json(await getBill());
}
