import { getSettings, saveSettings } from "@/lib/restock/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await getSettings());
}
export async function POST(req: Request) {
  return Response.json(await saveSettings(await req.json().catch(() => ({}))));
}
