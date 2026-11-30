import { ensureDb } from "@/lib/ensure-db";
import { getChanges, getPhase, undo } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const b = await req.json().catch(() => ({}));
  const removed = await undo(b?.id ? Number(b.id) : undefined);
  return Response.json({ removed, changes: await getChanges(), phase: await getPhase() });
}
