import { ensureDb } from "@/lib/ensure-db";
import { say } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const { role, text } = await req.json();
  if (!text) return Response.json({ ok: false }, { status: 400 });
  await say(role === "agent" ? "agent" : "user", String(text));
  return Response.json({ ok: true });
}
