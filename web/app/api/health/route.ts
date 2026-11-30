import { sql } from "@/lib/db";
import { keys } from "@/lib/keys";

export const dynamic = "force-dynamic";

export async function GET() {
  let db = false;
  try {
    await sql`select 1`;
    db = true;
  } catch {}
  return Response.json({ ok: true, db, keys: keys() });
}
