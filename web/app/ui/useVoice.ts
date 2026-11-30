"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Room } from "livekit-client";

export type VoiceState = "off" | "connecting" | "listening" | "thinking" | "speaking" | "nokey" | "error";

const LIVE: VoiceState[] = ["listening", "thinking", "speaking"];

/**
 * Connects to LiveKit (token from /api/livekit/token?mode=...) and follows the agent's state.
 * Agent state comes from the remote participant attribute `lk.agent.state`; active speakers are only a fallback.
 * toggle() starts or stops the call, so the mic button is the only control needed. stop() is safe to call when off.
 */
export function useVoice(mode: "counter" | "owner" = "counter") {
  const [state, setState] = useState<VoiceState>("off");
  const [lang, setLang] = useState("");
  const room = useRef<Room | null>(null);

  const stop = useCallback(async () => {
    const r = room.current;
    room.current = null;
    setState("off");
    setLang("");
    try { await r?.disconnect(); } catch {}
  }, []);

  const start = useCallback(async () => {
    setState("connecting");
    try {
      const t = await (await fetch(`/api/livekit/token?mode=${mode}`, { cache: "no-store" })).json();
      if (t.error) return setState("nokey");
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const r = new Room();
      room.current = r;
      let seenAgentState = false;

      const fromAttrs = (attrs: Record<string, string>) => {
        if (attrs["kirana.lang"]) setLang(attrs["kirana.lang"]);
        const s = attrs["lk.agent.state"];
        if (!s) return;
        seenAgentState = true;
        setState(s === "thinking" ? "thinking" : s === "speaking" ? "speaking" : "listening");
      };

      r.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.dataset.voice = "agent";
          document.body.appendChild(el);
        }
      });
      r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
      r.on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
        if (!p.isLocal) fromAttrs(p.attributes);
      });
      r.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (!seenAgentState) setState(speakers.some((s) => !s.isLocal) ? "speaking" : "listening");
      });
      r.on(RoomEvent.Disconnected, () => {
        if (room.current === r) {
          room.current = null;
          setState("off");
          setLang("");
        }
      });

      await r.connect(t.url, t.token);
      await r.localParticipant.setMicrophoneEnabled(true);
      setState("listening");
      r.remoteParticipants.forEach((p) => fromAttrs(p.attributes));
    } catch {
      room.current?.disconnect().catch(() => {});
      room.current = null;
      setState("error");
    }
  }, [mode]);

  const toggle = useCallback(() => {
    if (LIVE.includes(state) || state === "connecting") void stop();
    else void start();
  }, [state, start, stop]);

  useEffect(() => () => {
    room.current?.disconnect().catch(() => {});
    document.querySelectorAll("audio[data-voice=agent]").forEach((el) => el.remove());
  }, []);

  return { state, lang, on: LIVE.includes(state) || state === "connecting", toggle, stop };
}
