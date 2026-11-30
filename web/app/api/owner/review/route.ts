import { ensureDb } from "@/lib/ensure-db";
import { review } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  return Response.json((await review()) ?? { error: "no changes to review" });
}
