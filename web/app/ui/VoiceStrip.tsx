"use client";
import type { VoiceState } from "./useVoice";

export type Mode = "idle" | "listening" | "thinking" | "speaking";
export type StripState = {
  mode: Mode;
  /** Short status text next to the mic ("Listening", "Thinking", ...). */
  word: string;
  /** -1 none, 0 Hear, 1 Understand, 2 Act, 3 Speak. */
  stage: number;
  /** Extra hint when voice is unavailable ("Voice key not set: type below"). */
  hint?: string;
};

export const PIPE = ["Hear", "Understand", "Act", "Speak"];

const WORD: Record<Mode, string> = { idle: "Tap the mic", listening: "Listening", thinking: "Thinking", speaking: "Speaking" };

/** Combine voice state and the typed-path stage into what the strip shows. Typed activity wins while it runs. */
export function useStrip(voice: VoiceState, typedStage: number): StripState {
  if (typedStage >= 0) {
    const mode: Mode = typedStage === 3 ? "speaking" : "thinking";
    return { mode, word: WORD[mode], stage: typedStage };
  }
  if (voice === "listening") return { mode: "listening", word: WORD.listening, stage: 0 };
  if (voice === "thinking") return { mode: "thinking", word: WORD.thinking, stage: 1 };
  if (voice === "speaking") return { mode: "speaking", word: WORD.speaking, stage: 3 };
  if (voice === "connecting") return { mode: "idle", word: "Connecting", stage: -1 };
  if (voice === "nokey") return { mode: "idle", word: "Voice is off", stage: -1, hint: "Voice key not set: type below" };
  if (voice === "error") return { mode: "idle", word: "Voice is off", stage: -1, hint: "Voice did not connect: type below" };
  return { mode: "idle", word: WORD.idle, stage: -1 };
}

export function Wave() {
  return (
    <span className="wave" aria-hidden="true">
      <i /><i /><i /><i /><i /><i /><i />
    </span>
  );
}

/** Hear ▸ Understand ▸ Act ▸ Speak bars. */
export function Pipeline({ stage }: { stage: number }) {
  return (
    <ol className="pipe" aria-label="Voice steps">
      {PIPE.map((label, k) => (
        <li key={label} className={k < stage ? "done" : k === stage ? "on" : ""} aria-current={k === stage ? "step" : undefined}>
          <span className="bar" />
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Round mic button with a pulse ring while listening. Tap starts or stops voice. */
export function MicButton({ strip, on, onClick, size = 56 }: { strip: StripState; on: boolean; onClick: () => void; size?: number }) {
  return (
    <button
      type="button"
      className={`mic m-${strip.mode}`}
      style={{ width: size, height: size }}
      aria-label={on ? "Stop voice" : "Start voice"}
      aria-pressed={on}
      onClick={onClick}
    >
      <span className="ring" />
      <svg width={size * 0.43} height={size * 0.43} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}

/** Mic button + state word + wave. */
export default function VoiceStrip({ strip, on, onMic }: { strip: StripState; on: boolean; onMic: () => void }) {
  return (
    <div className={`vstrip m-${strip.mode}`}>
      <MicButton strip={strip} on={on} onClick={onMic} />
      <div className="vstrip-text">
        <b>{strip.word}</b>
        {strip.hint ? <span className="vstrip-hint">{strip.hint}</span> : <Wave />}
      </div>
    </div>
  );
}
