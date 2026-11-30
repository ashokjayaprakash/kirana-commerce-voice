import { sql } from "@/lib/db";
import { getDistributor } from "@/lib/restock/distributors";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = getDistributor(id);
  if (!d) return Response.json({ error: "not found" }, { status: 404 });
  const [latest] = await sql`select max(run_id) as run_id from (
    select run_id from messages where channel = ${id} union all select run_id from purchase_orders where distributor_id = ${id}) x`;
  const runId = latest?.run_id ?? null;
  const thread = runId
    ? await sql`select id, role, text, created_at from messages where channel = ${id} and run_id = ${runId} order by id`
    : [];
  const orders = runId
    ? await sql`select id, status, lines, total::float as total, reason from purchase_orders where distributor_id = ${id} and run_id = ${runId} order by id`
    : [];
  return Response.json({ id, name: d.name, terms: d.terms, needsApproval: d.poNeedsApproval, runId, thread, orders });
}
