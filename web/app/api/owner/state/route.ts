import { ensureDb } from "@/lib/ensure-db";
import { getState } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  return Response.json(await getState(since));
}
