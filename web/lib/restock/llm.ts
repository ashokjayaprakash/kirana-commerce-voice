/** Optional Sarvam LLM call. Returns null when no key, on error or after 8 s: callers fall back to data. */
export async function llm(system: string, user: string, ms = 8000): Promise<string | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`${process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v1"}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "api-subscription-key": key },
      body: JSON.stringify({
        model: process.env.SARVAM_LLM_MODEL || "sarvam-30b",
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        temperature: 0.4,
        max_tokens: 120,
      }),
      signal: AbortSignal.timeout(ms),
    });
    if (!res.ok) return null;
    const j: any = await res.json();
    const t = j?.choices?.[0]?.message?.content;
    return typeof t === "string" && t.trim() ? t.trim() : null;
  } catch {
    return null;
  }
}
