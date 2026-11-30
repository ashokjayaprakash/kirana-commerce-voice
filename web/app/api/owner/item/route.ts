import { ensureDb } from "@/lib/ensure-db";
import { itemCardFor } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const card = await itemCardFor(new URL(req.url).searchParams.get("q") ?? "");
  return card ? Response.json({ card }) : Response.json({ card: null, error: "no such item" }, { status: 404 });
}
