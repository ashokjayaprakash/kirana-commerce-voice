import { agentCard } from "@/lib/restock/distributor-agent";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = agentCard(id, new URL(req.url).origin);
  return card ? Response.json(card) : Response.json({ error: "not found" }, { status: 404 });
}
