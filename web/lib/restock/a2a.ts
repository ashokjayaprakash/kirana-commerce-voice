import { sql } from "../db";

/** Call a distributor agent over A2A JSON-RPC (HTTP to the app's own origin). Returns the reply data part. */
export async function a2aSend(base: string, distId: string, data: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${base}/api/a2a/distributor/${distId}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "message/send",
      params: { message: { kind: "message", messageId: crypto.randomUUID(), role: "user", parts: [{ kind: "data", data }] } },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const j: any = await res.json();
  if (j.error) throw new Error(j.error.message);
  return j.result?.parts?.find((p: any) => p.kind === "data")?.data;
}

export async function logMessage(runId: number | null, channel: string, role: string, text: string) {
  await sql`insert into messages (run_id, channel, role, text) values (${runId}, ${channel}, ${role}, ${text})`;
}
