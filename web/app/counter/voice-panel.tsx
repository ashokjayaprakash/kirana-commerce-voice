"use client";

import { useRef, useState } from "react";
import type { Room } from "livekit-client";

type State = "idle" | "connecting" | "listening" | "speaking" | "nokey" | "error";

export default function VoicePanel() {
  const [state, setState] = useState<State>("idle");
  const room = useRef<Room | null>(null);
  const audio = useRef<HTMLDivElement>(null);

  async function start() {
    setState("connecting");
    try {
      const res = await fetch("/api/livekit/token");
      const t = await res.json();
      if (t.error) return setState("nokey");
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const r = new Room();
      room.current = r;
      r.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) audio.current?.appendChild(track.attach());
      });
      r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
      r.on(RoomEvent.ActiveSpeakersChanged, (speakers) =>
        setState(speakers.some((s) => !s.isLocal) ? "speaking" : "listening"),
      );
      r.on(RoomEvent.Disconnected, () => setState("idle"));
      await r.connect(t.url, t.token);
      await r.localParticipant.setMicrophoneEnabled(true);
      setState("listening");
    } catch {
      setState("error");
    }
  }

  async function end() {
    await room.current?.disconnect();
    room.current = null;
    setState("idle");
  }

  const live = state === "listening" || state === "speaking";
  const label: Record<State, string> = {
    idle: "Voice is off",
    connecting: "Connecting...",
    listening: "Listening",
    speaking: "Speaking",
    nokey: "Voice key not set: use the text box",
    error: "Voice failed to connect: use the text box",
  };

  return (
    <div>
      <button onClick={start} disabled={live || state === "connecting"}>Start voice</button>{" "}
      <button onClick={end} disabled={!live}>End</button>{" "}
      <span>{label[state]}</span>
      <div ref={audio} hidden />
    </div>
  );
}
