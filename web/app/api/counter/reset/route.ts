import { seed } from "@/lib/seed";
import { denied, clearSetting } from "../_util";

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  await seed();
  await clearSetting("counter_lowstock");
  await clearSetting("counter_pending");
  return Response.json({ ok: true });
}
