import { sql } from "@/lib/db";

/** If AGENT_KEY is set and an x-agent-key header is sent, they must match. Page requests send no header. */
export function denied(req: Request): Response | null {
  const sent = req.headers.get("x-agent-key");
  if (sent && process.env.AGENT_KEY && sent !== process.env.AGENT_KEY)
    return Response.json({ error: "bad agent key" }, { status: 401 });
  return null;
}

export const say = (role: "user" | "agent", text: string) =>
  sql`insert into messages (channel, role, text) values ('counter', ${role}, ${text})`;

export async function getSetting<T>(key: string): Promise<T | null> {
  const [r] = await sql`select value from settings where key = ${key}`;
  return (r?.value as T) ?? null;
}
export const putSetting = (key: string, value: unknown) =>
  sql`insert into settings (key, value) values (${key}, ${sql.json(value as any)})
    on conflict (key) do update set value = excluded.value`;
export const clearSetting = (key: string) => sql`delete from settings where key = ${key}`;
