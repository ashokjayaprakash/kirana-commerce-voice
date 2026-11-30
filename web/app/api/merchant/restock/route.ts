import { startRun } from "@/lib/restock/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const base = process.env.WEB_URL || new URL(req.url).origin;
  return Response.json({ runId: await startRun(base) });
}
