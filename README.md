# Kirana Commerce Voice

A Tamil-English voice app for a Chennai kirana shop (Murugan Stores). On `/counter` the shopper speaks the items, the
bill builds and is read back, "bill pannu" shows a UPI QR, and "paid" saves the sale and reduces stock. When an item
runs low, the counter says so out loud. On `/owner` the owner checks stock and prices by voice, and one
"approve pannu" reads all the changes back and saves them. A merchant agent restocks from two distributor agents over
A2A, within a spending limit. Theme: Livelihoods and small business.

## Architecture

```
 Browser: /counter  /owner  /browse  /merchant       /distributor/[id]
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
  plan for the deployed site.

`docker compose` always uses the bundled local LiveKit and the local agent (`kirana-voice-local`), whatever `.env` says.
The LiveKit Cloud keys in `.env` are used only by the cloud agent deploy and Vercel (`kirana-voice-cloud`).

Every variable is listed in `.env.example` with a one-line note.

## Screens

| Path | What it shows |
|---|---|
| `/counter` | The shopper's voice-first bill: lines build as items are spoken. "bill pannu" shows the UPI QR, "paid" saves the sale, and a low-stock alert is shown and spoken. |
| `/owner` | The owner's mode. Ask about an item, stock in, price change, "thappu" to correct the last line, what is low, restock, today's sales, and "enna kettaanga" for missed asks (7 days). `/browse` has Stock (with a Missed column), Sales today and Missed asks tabs. Changes build as a draft; one "approve pannu" reads them back and saves them all. |
| `/browse` | Stock and today's sales as tables. Tap only, no typing. |
| `/distributor/sri-balaji` | Sri Balaji Traders' agent console: the thread with the merchant and its orders. Orders wait here for Approve or Reject. |
| `/distributor/chennai-wholesale` | Chennai Wholesale Agent's console: the thread and its orders. |

`/merchant` now redirects to `/owner`.

## Themes and views

- **Theme:** `day` (default), `night` or `classic`. Use `?theme=day|night|classic` or the switcher in the top bar.
- **View:** `soundbox`, `mobile` or `tablet`. Use `?view=soundbox|mobile|tablet` or the switcher. The default is tablet
  above 900 px wide and mobile below.

A choice made with the switcher is remembered in this browser.

## Try it without keys

Typing was removed from the screens; the screens are voice only. The typed script below runs with `scripts/smoke.sh`, or by hand with `curl -X POST -H 'content-type: application/json' -d '{"text":"rendu kilo ponni rice"}' localhost:3000/api/counter/text` (and `/api/owner/text`).

1. On the counter, these lines in order:
   - `rendu kilo ponni rice`
   - `oru Aashirvaad atta`
   - `seri`
   - `atta vendam`
   - `bill pannu`
   - `Customer paid`
2. On the owner screen, these lines in order:
   - `toor dal evlo irukku`
   - `ponni rice 20 kilo vandhuchu`
   - `ponni rice kilo 72`
   - `ponni rice 5 kg vilai 340`
   - `thappu 345`
   - `enna stock kammi`
   - `restock`
   - `approve`
   - `aama`
   - `innaiku sales`
3. On `/distributor/sri-balaji`, click **Reject**.

## Smoke check

```bash
scripts/smoke.sh [url]
```

The URL defaults to http://localhost:3000. The script runs the typed counter and owner happy paths, then checks
`/api/browse`, and prints PASS or FAIL per step.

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
web/      Next.js app: pages (/counter, /owner, /browse, /distributor/[id]), API routes, lib/ (counter and restock logic)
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
