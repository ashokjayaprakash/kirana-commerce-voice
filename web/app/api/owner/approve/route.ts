import { ensureDb } from "@/lib/ensure-db";
import { approveAll, getState } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const r = await approveAll(new URL(req.url).origin);
  return Response.json({ ...r, ...(await getState()) });
}
