import { approve } from "@/lib/restock/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const body: any = await req.json().catch(() => ({}));
  const base = process.env.WEB_URL || new URL(req.url).origin;
  const run = await approve(base, Number((await params).id), !!body.alternatives);
  return run ? Response.json(run) : Response.json({ error: "not found" }, { status: 404 });
}
