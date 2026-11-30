import { ensureDb } from "@/lib/ensure-db";
import { resetOwner } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  await resetOwner();
  return Response.json({ ok: true });
}
