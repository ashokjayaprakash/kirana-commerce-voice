import { AccessToken } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Must match the name the agent worker registers with (agent/src/config.ts).
const AGENT_NAME = process.env.LIVEKIT_AGENT_NAME || "kirana-voice-cloud";

export async function GET(req: Request) {
  const e = process.env;
  if (!e.LIVEKIT_URL || !e.LIVEKIT_API_KEY || !e.LIVEKIT_API_SECRET) {
    return NextResponse.json({ error: "key not set" });
  }
  const mode = new URL(req.url).searchParams.get("mode") === "owner" ? "owner" : "counter";
  const room = `${mode}-${crypto.randomUUID().slice(0, 8)}`;
  const at = new AccessToken(e.LIVEKIT_API_KEY, e.LIVEKIT_API_SECRET, { identity: mode, ttl: "2h" });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true });
  // Explicit dispatch: joining with this token asks LiveKit to send the named agent into the room.
  at.roomConfig = new RoomConfiguration({ agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })] });
  return NextResponse.json({
    url: e.LIVEKIT_PUBLIC_URL || (e.LIVEKIT_URL.includes("://livekit:") ? "ws://localhost:7880" : e.LIVEKIT_URL),
    token: await at.toJwt(),
    room,
  });
}
