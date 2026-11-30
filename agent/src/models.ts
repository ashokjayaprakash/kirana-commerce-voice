import { stt as lkStt } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import * as sarvam from "@livekit/agents-plugin-sarvam";
import { sarvamBase, sarvamKey, sarvamLlm, sarvamStt, shop } from "./config.js";

/**
 * Sarvam STT with its turn signals repaired for hands-free turns: after END_SPEECH the plugin answers the transcript
 * with another START_OF_SPEECH, which leaves the session thinking the shopper still talks. That start is dropped
 * when the transcript follows at once (same fix as the reference build).
 */
class HandsFreeSTT extends sarvam.STT {
  override stream(options?: Parameters<sarvam.STT["stream"]>[0]) {
    const s = super.stream(options);
    const queue = (s as unknown as { queue: { put: (ev: lkStt.SpeechEvent) => void } }).queue;
    const put = queue.put.bind(queue);
    let afterEnd = false;
    let held: lkStt.SpeechEvent | undefined;
    queue.put = (ev) => {
      if (ev.type === lkStt.SpeechEventType.START_OF_SPEECH && afterEnd) {
        held = ev;
        queueMicrotask(() => {
          if (!held) return;
          const start = held;
          held = undefined;
          afterEnd = false;
          put(start);
        });
        return;
      }
      if (ev.type === lkStt.SpeechEventType.FINAL_TRANSCRIPT) held = undefined;
      afterEnd = ev.type === lkStt.SpeechEventType.END_OF_SPEECH;
      put(ev);
    };
    return s;
  }
}

/** Counter listens with auto-detect ("unknown") so mixed speech is heard as said; the owner stays on the shop language. */
export const buildModels = (owner = false) => ({
  stt: new HandsFreeSTT({
    apiKey: sarvamKey,
    model: sarvamStt as "saaras:v3",
    languageCode: (owner ? shop.voice.language : "unknown") as sarvam.STTV3Languages,
    // translit: Latin script, so words match catalog aliases.
    mode: "translit",
    flushSignal: true, // Sarvam's own VAD ends the turn: hands-free
    highVadSensitivity: true,
  }),
  llm: new openai.LLM({
    baseURL: sarvamBase,
    apiKey: sarvamKey,
    model: sarvamLlm,
    temperature: shop.voice.llmTemperature,
  }),
  tts: new sarvam.TTS({
    apiKey: sarvamKey,
    model: shop.voice.tts.model as "bulbul:v3",
    speaker: shop.voice.tts.speaker,
    pace: shop.voice.tts.pace,
    temperature: shop.voice.tts.temperature,
    targetLanguageCode: shop.voice.language as sarvam.TTSLanguages,
  }),
});
