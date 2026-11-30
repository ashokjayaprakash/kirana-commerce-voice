import { ensureDb } from "@/lib/ensure-db";
import { cancelReview, getChanges, getPhase } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  await cancelReview();
  return Response.json({ phase: await getPhase(), changes: await getChanges() });
}
