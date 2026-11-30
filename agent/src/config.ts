import { readFileSync } from "node:fs";

// data/ sits next to agent/ both in the repo and in the Docker image (/app/data, /app/agent).
export const shop = JSON.parse(
  readFileSync(new URL("../../data/shop.json", import.meta.url), "utf8"),
) as {
  brand: { persona: string };
  voice: {
    language: string;
    greeting: string;
    goodbye: string;
    llmTemperature: number;
    tts: { model: string; speaker: string; pace: number; temperature: number };
    turn: { endpointingMs: number; interruptMinMs: number; interruptMinWords: number };
  };
};

export const AGENT_NAME = "kirana-counter";
export const webUrl = process.env.WEB_URL || "http://localhost:3000";
export const sarvamKey = process.env.SARVAM_API_KEY || "";
export const sarvamBase = process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v1";
export const sarvamLlm = process.env.SARVAM_LLM_MODEL || "sarvam-105b-conversations";
export const sarvamStt = process.env.SARVAM_STT_MODEL || "saaras:v3";

export const keysSet = () =>
  !!(sarvamKey && process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
