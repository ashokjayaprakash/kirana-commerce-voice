import { seedIfEmpty } from "./seed";

const g = globalThis as unknown as { __dbReady?: Promise<boolean> };

/** Apply the schema and seed an empty database, once per process (Neon starts empty). */
export function ensureDb() {
  if (!g.__dbReady) g.__dbReady = seedIfEmpty().catch((e) => ((g.__dbReady = undefined), Promise.reject(e)));
  return g.__dbReady;
}
