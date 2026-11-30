import { sql } from "@/lib/db";
import { logMessage } from "@/lib/restock/a2a";
import { proposeAlternative } from "@/lib/restock/engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; poId: string }> }) {
  const { id, poId } = await params;
  const body: any = await req.json().catch(() => ({}));
  const approve = body.decision === "approve";
  const reason = approve ? null : String(body.reason || "Cannot supply this order");
  const [po] = await sql`update purchase_orders set status = ${approve ? "placed" : "rejected"}, reason = ${reason}
    where id = ${Number(poId)} and distributor_id = ${id} and status = 'pending' returning *`;
  if (!po) return Response.json({ error: "no pending order" }, { status: 404 });
  await logMessage(po.run_id, id, "distributor", approve ? `Order #${po.id} approved.` : `Order #${po.id} rejected: ${reason}`);
  if (!approve) await proposeAlternative(po.id);
  return Response.json({ id: po.id, status: po.status, reason: po.reason });
}
