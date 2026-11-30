import { ServerOptions, cli } from "@livekit/agents";
import { fileURLToPath } from "node:url";
import { AGENT_NAME, keysSet } from "./config.js";

if (!keysSet()) {
  // No keys: stay alive and idle so docker compose stays healthy.
  console.log("voice keys not set, agent idle");
  setInterval(() => {}, 1 << 30);
} else {
  cli.runApp(
    new ServerOptions({
      agent: fileURLToPath(new URL("./agent.ts", import.meta.url)),
      agentName: AGENT_NAME,
      port: Number(process.env.VOICE_WORKER_PORT ?? 8081),
    }),
  );
}
