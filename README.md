# Kirana Commerce Voice

A Tamil-English voice counter for a Chennai kirana shop (Murugan Stores). The shopper speaks the items, the bill
builds and is read back, "bill pannu" shows a UPI QR, and "paid" saves the sale and reduces stock. When an item runs
low, the counter says so out loud. A merchant agent restocks from two distributor agents over A2A, within a spending
limit. Theme: Livelihoods and small business.

## Architecture

```
 Browser: /counter             /merchant              /distributor/[id]
   │ WebRTC audio               │ HTTP                   │ HTTP
   │ + polls /api/counter/state │                        │
   │   every 1 s (HTTP)         │                        │
   ▼                            ▼                        ▼
 LiveKit (Cloud free / livekit-server --dev in Docker)
   │
   ▼
 agent/  voice worker (LiveKit Agents, Node)            web/  Next.js app (Vercel / Docker)
   Sarvam Saaras STT → Sarvam LLM (tools) → Bulbul TTS   ├─ /api/counter/*   bill, stock, QR, pay, lost sales
   tools call web /api/counter/* with AGENT_KEY  ───────►├─ /api/merchant/*  summary, restock runs, settings
                                                        ├─ /api/a2a/distributor/[id]  distributor agents (A2A)
                                                        ├─ /api/livekit/token
                                                        └─ lib/  resolver, bill, decide, engine, db
                                                                   │
                                                                   ▼
                                                          Postgres (Neon / Docker)
```

## Run it

No keys are needed.

```bash
docker compose up --build
```

Open http://localhost:3000.

Optional keys: copy `.env.example` to `.env` and fill in:

- **Sarvam** (`SARVAM_API_KEY`): voice (speech-to-text, text-to-speech) and the LLM.
- **LiveKit** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`): voice transport. Use a LiveKit Cloud free
  plan, or leave the defaults to use the bundled local server.

Every variable is listed in `.env.example` with a one-line note.

## Screens

| Path | What it shows |
|---|---|
| `/counter` | The shopper's bill: items, quantities and total. Type or speak items, "bill pannu" shows the UPI QR, "paid" saves the sale and shows any low-stock alert. |
| `/merchant` | Today's sales, bills, missed asks, low items with days left, and spending used against the limit. "Run restock check" starts a run; you approve the best offers or the alternatives. Also settings and a chat box. |
| `/distributor/sri-balaji` | Sri Balaji Traders' agent console: the thread with the merchant and its orders. Orders wait here for Approve or Reject. |
| `/distributor/chennai-wholesale` | Chennai Wholesale Agent's console: the thread and its orders. |

## Try it without keys

1. On `/counter`, type these lines one at a time:
   - `rendu kilo ponni rice`
   - `oru Aashirvaad atta`
   - `seri`
   - `atta vendam`
   - `bill pannu`
   - `Customer paid`
2. On `/merchant`, click **Run restock check**, then **Approve**.
3. On `/distributor/sri-balaji`, click **Reject**.
4. Back on `/merchant`, click **Approve alternatives**.

## Smoke check

```bash
scripts/smoke.sh [url]
```

The URL defaults to http://localhost:3000. The script runs the typed happy path and prints PASS or FAIL per step.

## What it depends on

- **Sarvam**: speech-to-text (Saaras), the LLM, and text-to-speech (Bulbul).
- **LiveKit**: carries the voice audio between the browser and the voice worker.
- **Postgres**: bills, stock, sales, restock runs and messages.

If a provider stops, the app keeps going:

- The typed counter works from the data alone. Its phrase matching is deterministic and does not call the LLM.
- Restock works from data prices. An LLM call that fails or takes over 8 seconds returns nothing and the app
  falls back to the data.
- Without Sarvam or LiveKit, voice shows "key not set" and the rest of the app is unaffected.

Each provider sits behind one small module:

- Sarvam LLM: `web/lib/restock/llm.ts`
- Sarvam voice models and agent config: `agent/src/models.ts`, `agent/src/config.ts`
- LiveKit token: `web/app/api/livekit/token/route.ts`
- Postgres: `web/lib/db.ts`

## Repo layout

```
web/      Next.js app: pages (/counter, /merchant, /distributor/[id]), API routes, lib/ (counter and restock logic)
agent/    LiveKit voice worker (Sarvam STT, LLM and TTS; calls the web counter API)
db/       schema.sql and seed.ts (Postgres 16)
data/     shop.json (voice persona, UPI, colours), catalog.json (products), merchant-agent.json,
          distributors/ (two distributor agents)
scripts/  smoke.sh
docker-compose.yml   postgres, web, livekit, agent
PLAN.md, AGENTS.md   plan, rules and API contract
```

---

Built during the hackathon (from 27 Nov 2026), by voice with Wispr Flow and Claude Code.
