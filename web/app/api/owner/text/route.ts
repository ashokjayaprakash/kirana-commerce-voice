import { ensureDb } from "@/lib/ensure-db";
import { getState, handleText, say } from "@/lib/owner";
import { denied } from "../../counter/_util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await ensureDb();
  const said = String((await req.json()).text ?? "").trim();
  if (!said) return Response.json({ reply: "", ...(await getState()) });
  await say("user", said);
  const reply = await handleText(said, new URL(req.url).origin);
  await say("agent", reply);
  return Response.json({ reply, ...(await getState()) });
}
