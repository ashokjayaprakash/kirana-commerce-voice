# Kirana Commerce Voice · AJ Stores

**Just talk, in any Indian language.** Voice-first billing and stock for kirana shops. The bill, payment and stock
update themselves.

- **Pitch deck:** [Google Slides](https://docs.google.com/presentation/d/1dBECL67kmLIkeX8s_zlYtzvTiKe5XVciwn7CXnsl6kA/edit?slide=id.p5#slide=id.p5) · [PDF](docs/pitch-deck.pdf)
- **Demo video:** _YouTube link coming soon_ <!-- TODO: replace with the YouTube URL -->

Theme: Livelihoods and small business · India Runs on Voice (Scaler x Wispr Flow).

## Why

India has 1.2-1.3 crore kirana shops, and most run on memory and a notebook. Owners can't type while they serve,
and most apps need English typing. So sales, stock and missed demand go unrecorded.

Kirana Commerce lets the shopper and the owner just speak, in Tamil, English or four other Indian languages.

```mermaid
flowchart LR
    S["🛒 Shopper<br/>'rendu kilo ponni rice'"] --> C["/counter<br/>bill builds line by line"]
    C -->|"'bill pannu'"| Q["Total spoken<br/>+ UPI QR"]
    Q -->|"'paid'"| P["Sale saved<br/>stock reduced"]
    P -->|item runs low| L["Low-stock alert<br/>spoken"]
    O["🧑‍💼 Owner<br/>'20 kilo vandhuchu'"] --> OW["/owner<br/>stock, prices, restock"]
    OW -->|"'approve pannu'"| D["Changes read back<br/>and saved"]
    OW -->|restock| R["Merchant agent orders<br/>from distributors (A2A)"]
```

**Four phrases run the counter:**

| Step | Tamil | English | Result |
|---|---|---|---|
| Say items | Rendu kilo arisi | Two kilo rice | Bill builds line by line |
| Fix it | Arisi vendam | Remove the rice | Item removed, bill read back |
| Make the bill | Bill pannu | Make the bill | Total spoken, UPI QR shown |
| Confirm payment | Paid aachu | Paid | Sale saved, stock updated |

## How it works

```mermaid
flowchart TB
    subgraph Browser
        CT["/counter"]
        OWN["/owner"]
        BR["/browse"]
    end

    subgraph Voice["agent/ · voice worker (LiveKit Agents, Node)"]
        STT["Sarvam Saaras<br/>speech → text"] --> LLM["Sarvam LLM<br/>+ tools"] --> TTS["Sarvam Bulbul<br/>text → speech"]
    end

    subgraph Web["web/ · Next.js (Vercel / Docker)"]
        API["/api/counter/* · /api/owner/*<br/>bill, stock, QR, pay, missed asks"]
        M["/api/merchant/*<br/>restock runs, spending limit"]
        A2A["/api/a2a/distributor/[id]<br/>Sri Balaji · Chennai Wholesale"]
        LIB["lib/ · resolver, bill, decide, engine"]
    end

    DB[("Postgres<br/>Neon / Docker")]

    CT & OWN <-->|WebRTC audio| LK["LiveKit<br/>(Cloud or local dev)"]
    LK <--> STT
    TTS --> LK
    LLM -->|"tool calls (AGENT_KEY)"| API
    CT & OWN & BR -->|"HTTP · polls state every 1 s"| API
    M -->|A2A| A2A
    API & M & A2A --> LIB --> DB
```

One voice turn:

```mermaid
sequenceDiagram
    actor Shopper
    participant LK as LiveKit
    participant AG as Voice agent
    participant API as web /api/counter
    participant DB as Postgres
    Shopper->>LK: "rendu kilo ponni rice"
    LK->>AG: audio
    AG->>AG: Saaras STT → text
    AG->>API: lookup (catalog facts)
    API->>DB: match item, price, stock
    AG->>AG: LLM picks a tool
    AG->>API: add line to bill
    API->>DB: save bill line
    AG->>LK: Bulbul TTS reply
    LK->>Shopper: "Ponni rice bill-la potten. Vera enna?"
    Note over Shopper,API: Screen polls /api/counter/state and shows the new line
```

**If a provider stops, the app keeps going.** Item matching is deterministic and works without the LLM. Restock falls
back to data prices if the LLM fails or takes over 8 seconds. Without Sarvam or LiveKit keys, voice shows "key not set"
and the rest works.

## Run it

No keys are needed.

```bash
docker compose up --build
```

Open http://localhost:3000.

For live voice, copy `.env.example` to `.env` and add:

- **Sarvam** (`SARVAM_API_KEY`): speech-to-text, the LLM and text-to-speech.
- **LiveKit** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`): voice transport.

`docker compose` always uses the bundled local LiveKit and local agent. The LiveKit Cloud keys are used only by the
cloud deploy (see [DEPLOY.md](DEPLOY.md)). Every variable is described in `.env.example`.

## Screens

| Path | What it does |
|---|---|
| `/counter` | Shopper's voice bill. "bill pannu" shows the UPI QR, "paid" saves the sale, low stock is shown and spoken. |
| `/owner` | Owner's voice mode: ask stock, stock in, change prices, "thappu" to fix the last line, low stock, restock, today's sales, missed asks. One "approve pannu" saves all changes. |
| `/browse` | Stock, today's sales and missed asks as tables. Tap only. |

Themes: `?theme=day|night|classic`. Views: `?view=soundbox|mobile|tablet`. Both are also in the top-bar menu.

## Try it without voice

```bash
scripts/smoke.sh [url]   # default http://localhost:3000, prints PASS/FAIL per step
```

Or send a line by hand:

```bash
curl -X POST -H 'content-type: application/json' \
  -d '{"text":"rendu kilo ponni rice"}' localhost:3000/api/counter/text
```

Counter script: `rendu kilo ponni rice` → `oru Aashirvaad atta` → `seri` → `atta vendam` → `bill pannu` →
`Customer paid`.

Owner script (`/api/owner/text`): `toor dal evlo irukku` → `ponni rice 20 kilo vandhuchu` → `ponni rice kilo 72` →
`thappu 345` → `enna stock kammi` → `restock` → `approve` → `aama` → `innaiku sales`.

## Repo layout

```
web/      Next.js app: pages, API routes, lib/ (counter, owner and restock logic)
agent/    LiveKit voice worker (Sarvam STT, LLM, TTS; calls the web API)
db/       schema.sql and seed.ts (Postgres 16)
data/     shop.json, catalog.json, merchant-agent.json, distributors/
docs/     pitch-deck.pdf
scripts/  smoke.sh, deploy-agent.sh
```

Plan, rules and API contract: [PLAN.md](PLAN.md), [AGENTS.md](AGENTS.md).

---

Built during the hackathon (from 27 Nov 2026), by voice with Wispr Flow and Claude Code.
