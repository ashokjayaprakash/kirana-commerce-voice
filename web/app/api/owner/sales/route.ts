import { ensureDb } from "@/lib/ensure-db";
import { salesCard, saveCard } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  return Response.json({ card: await saveCard(await salesCard()) });
}
