import { resolveItem } from "@/lib/resolve";
import { denied } from "../_util";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const d = denied(req);
  if (d) return d;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const { resolution, matches, substitute } = await resolveItem(q);
  return Response.json({ resolution, matches, substitute });
}
