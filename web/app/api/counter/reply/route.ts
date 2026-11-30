import { denied, say } from "../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const { role, text } = await req.json();
  if (text) await say(role === "user" ? "user" : "agent", String(text));
  return Response.json({ ok: true });
}
