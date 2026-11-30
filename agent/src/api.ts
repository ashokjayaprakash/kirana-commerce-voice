import { webUrl } from "./config.js";

/** Call the web app. Returns parsed JSON, or { error } so the model can say it failed. */
export async function api(method: "GET" | "POST", path: string, body?: unknown, timeoutMs?: number): Promise<any> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.AGENT_KEY) headers["x-agent-key"] = process.env.AGENT_KEY;
  try {
    const res = await fetch(webUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    return res.ok ? data : { error: data.error ?? `HTTP ${res.status}` };
  } catch (e) {
    return { error: String(e) };
  }
}

/** Show a line on the counter or owner page (transcript / agent reply). */
export const postReply = (role: "user" | "agent", text: string, path = "/api/counter/reply") => {
  if (text.trim()) void api("POST", path, { role, text });
};
