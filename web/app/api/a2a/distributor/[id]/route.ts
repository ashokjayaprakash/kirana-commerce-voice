import { logMessage } from "@/lib/restock/a2a";
import { handle } from "@/lib/restock/distributor-agent";
import { getDistributor } from "@/lib/restock/distributors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A2A JSON-RPC 2.0 `message/send` with one data part. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body: any = await req.json().catch(() => ({}));
  const rpcId = body.id ?? null;
  if (!getDistributor(id)) return Response.json({ jsonrpc: "2.0", id: rpcId, error: { code: -32602, message: "unknown distributor" } });
  if (body.method !== "message/send") return Response.json({ jsonrpc: "2.0", id: rpcId, error: { code: -32601, message: "method not found" } });
  const data = body.params?.message?.parts?.find((p: any) => p.kind === "data" || p.data)?.data ?? {};
  const out = await handle(id, data);
  const runId = data.runId ?? null;
  await logMessage(runId, id, "merchant", out.inText);
  await logMessage(runId, id, "distributor", out.text);
  return Response.json({
    jsonrpc: "2.0",
    id: rpcId,
    result: {
      kind: "message",
      messageId: crypto.randomUUID(),
      role: "agent",
      parts: [{ kind: "text", text: out.text }, { kind: "data", data: out.data }],
    },
  });
}
