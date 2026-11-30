import { getRun } from "@/lib/restock/engine";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const run = await getRun(Number((await params).id));
  return run ? Response.json(run) : Response.json({ error: "not found" }, { status: 404 });
}
