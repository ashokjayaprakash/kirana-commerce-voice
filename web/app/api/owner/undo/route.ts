import { ensureDb } from "@/lib/ensure-db";
import { getChanges, getPhase, undo } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const b = await req.json().catch(() => ({}));
  const item = String(b?.item ?? "").trim();
  const removed = await undo(item || undefined);
  if (!removed && item) return Response.json({ error: `No draft change for ${item}`, changes: await getChanges(), phase: await getPhase() });
  return Response.json({ removed, changes: await getChanges(), phase: await getPhase() });
}
