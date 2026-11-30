import { existsSync, readFileSync } from "node:fs";

// Repo and compose image: data/ sits next to agent/. LiveKit Cloud bundle (scripts/deploy-agent.sh): agent/data/.
const repoShop = new URL("../../data/shop.json", import.meta.url);
const bundleShop = new URL("../data/shop.json", import.meta.url);
export const shop = JSON.parse(
  readFileSync(existsSync(repoShop) ? repoShop : bundleShop, "utf8"),
) as {
  brand: { persona: string; counterPersona: string };
  voice: {
    language: string;
    greeting: string;
    languages: Record<string, { name: string; speaker: string; reply: string }>;
    ownerGreeting?: string;
    goodbye: string;
    llmTemperature: number;
    tts: { model: string; speaker: string; pace: number; temperature: number };
    turn: { endpointingMs: number; interruptMinMs: number; interruptMinWords: number };
  };
};

// Cloud agent and Vercel use the default; docker compose sets kirana-voice-local. Same value in web/app/api/livekit/token/route.ts.
export const AGENT_NAME = process.env.LIVEKIT_AGENT_NAME || "kirana-voice-cloud";
export const webUrl = process.env.WEB_URL || "http://localhost:3000";
export const sarvamKey = process.env.SARVAM_API_KEY || "";
export const sarvamBase = process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v1";
export const sarvamLlm = process.env.SARVAM_LLM_MODEL || "sarvam-105b-conversations";
export const sarvamStt = process.env.SARVAM_STT_MODEL || "saaras:v3";

export const keysSet = () =>
  !!(sarvamKey && process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
