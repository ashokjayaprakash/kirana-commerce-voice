# Kirana Commerce Voice: implementation plan

Hackathon Round 2 build. Deadline **30 Nov 2026, 11:59 pm IST** (submit by evening). Started 30 Nov, 12:55 IST.

A Tamil-English voice counter for a kirana shop (Murugan Stores, Chennai): the shopper speaks items, the bill builds
and is read back, "bill pannu" shows a UPI QR, "paid" saves the sale and reduces stock, low stock triggers a spoken
alert, and a merchant agent restocks from two distributor agents over A2A with a spending limit.

Reference (read only, never copy files wholesale): `../agentic-commerce-template` (old Medusa-based build).
New code is written here from scratch; small data files and prompts in `data/` are adapted from it.

## Architecture

```
 Browser: /counter          /merchant            /distributor/[id]
   │  WebRTC audio            │ HTTP                 │ HTTP
   ▼                          ▼                      ▼
 LiveKit (Cloud free / livekit-server --dev in Docker)
   │
   ▼
 agent/  voice worker (LiveKit Agents, Node)            web/  Next.js app (Vercel / Docker)
   Sarvam Saaras STT → Sarvam LLM (tools) → Bulbul TTS   ├─ /api/counter/*   bill, stock, QR, pay, lost sales
   tools call web /api/counter/* with AGENT_KEY  ───────►├─ /api/merchant/*  summary, restock runs, settings
                                                        ├─ /api/a2a/distributor/[id]  distributor agents (A2A JSON-RPC)
                                                        ├─ /api/livekit/token
                                                        └─ lib/  resolver, bill, decide, engine, db
                                                                   │
                                                                   ▼
                                                          Postgres (Neon / Docker)
```

## Hard rules (every task)

1. **No API keys needed to start.** `docker compose up` with no `.env` loads every page. Any feature that needs a
   key shows "key not set" and nothing crashes. The typed counter input works with no keys (deterministic path).
2. **Write new code.** Read the reference to learn behaviour; do not copy whole files. No Medusa, no UCP/ACP/OAuth.
3. **Smallest thing that works.** Happy-path sanity check only; no test suites, no edge-case tests.
4. **Never read, print or commit secrets.** Do not open any `.env*` file or `HACKATHON. md` in the reference repo.
   Keys come only from env vars named in `.env.example`.
5. **Commit after every working step** with a clear message (`T2: pay saves sale and reduces stock`). Stay on your
   task branch in your worktree; the orchestrator merges.
6. Only touch the paths your task owns (table below). Need a change elsewhere: note it in your final report.

## Stack

- pnpm workspace, Node 24, TypeScript everywhere.
- `web/`: Next.js (App Router, latest stable), plain CSS, `postgres` (porsager) driver, raw SQL, `qrcode`.
- `agent/`: `@livekit/agents`, `@livekit/agents-plugin-sarvam`, `@livekit/agents-plugin-openai` (Sarvam LLM through the
  OpenAI-compatible endpoint), as in the reference `apps/voice`.
- `web/lib/schema.ts` + `db/seed.ts` (reads `data/`). Postgres 16.
- `docker-compose.yml`: `postgres`, `livekit` (`livekit/livekit-server --dev`), `web`, `agent`.

## Data model (`web/lib/schema.ts`, owned by T1)

| Table | Columns (main) |
|---|---|
| products | sku pk, title, group_name, category, price, unit, stock, min_stock, avg_daily_sales, reorder_qty, purchase_prices jsonb, aliases jsonb, lost_sales_week |
| bills | id pk, status (open/checkout/paid/cancelled), total, created_at, paid_at |
| bill_lines | bill_id, sku, title, qty, unit_price |
| lost_sales | id, sku null, text, qty, created_at |
| settings | key pk, value jsonb (spending limit, period days, approval threshold, distributors, reorder days, max rounds, opening discount, trend band) |
| restock_runs | id pk, status, created_at, view jsonb (items, quotes, decisions, totals, messages) |
| purchase_orders | id pk, run_id, distributor_id, status (pending/placed/rejected), lines jsonb, total, reason |
| messages | id, run_id null, channel (merchant / distributor id), role, text, created_at |
| tool_log | id, source, tool, args jsonb, result jsonb, created_at |

## API contract (fixed now so T2, T3 and T4 can work in parallel)

All JSON. Agent calls send `x-agent-key: $AGENT_KEY` (any value locally; skipped when unset).

| Method + path | Body / query | Returns |
|---|---|---|
| GET `/api/health` | | `{ ok, db, keys: { sarvam, livekit } }` (booleans only) |
| GET `/api/counter/stock?q=` | text | `{ resolution: "one"|"many"|"none", matches: [{ sku, title, price, stock, unit }], substitute? }` |
| GET `/api/counter/bill` | | `{ id, status, lines: [{ sku, title, qty, unitPrice, lineTotal }], total }` (open bill, created if none) |
| POST `/api/counter/bill/lines` | `{ sku, qty }` qty 0 removes, otherwise sets | bill |
| POST `/api/counter/checkout` | | `{ bill, upi: { url, qrDataUrl } }` |
| POST `/api/counter/pay` | | `{ bill, lowStock: [{ sku, title, stock, minStock }] }` sale saved, stock reduced |
| POST `/api/counter/cancel` | | bill |
| POST `/api/counter/lost-sale` | `{ text, sku?, qty }` | `{ ok }` |
| POST `/api/counter/text` | `{ text }` | `{ reply, bill, upi?, lowStock? }`: deterministic, no LLM (resolver + shop.json words) |
| GET `/api/counter/state?since=` | message id | `{ bill, upi?, lowStock, messages }`: the counter page polls it every 1 s (Vercel-safe, no in-memory events) |
| POST `/api/counter/reply` | `{ role: "agent"|"user", text }` | `{ ok }` (agent posts transcripts and replies for the page) |
| POST `/api/counter/reset` | | `{ ok }` re-seeds stock, clears bills, runs, orders, messages |
| GET `/api/livekit/token` | | `{ url, token, room }` or `{ error: "key not set" }` |
| GET `/api/merchant/summary` | | sales today, bills, missed asks, low items with days left, spending used / limit |
| GET/POST `/api/merchant/settings` | settings object | settings |
| POST `/api/merchant/restock` | | `{ runId }` starts a run |
| GET `/api/merchant/restock/[id]` | | run view |
| POST `/api/merchant/restock/[id]/approve` | | run view (orders placed / sent for distributor approval) |
| POST `/api/merchant/chat` | `{ text }` | `{ reply }` (LLM with tools; "key not set" without key) |
| GET `/api/a2a/distributor/[id]/.well-known/agent-card.json` | | A2A agent card |
| POST `/api/a2a/distributor/[id]` | A2A JSON-RPC `message/send` | quote / counter-offer / order reply |
| GET `/api/distributor/[id]` | | console view: thread, orders |
| POST `/api/distributor/[id]/orders/[poId]` | `{ decision: "approve"|"reject", reason? }` | order |

## Tasks

| ID | Model | Depends on | Owns | Done when |
|---|---|---|---|---|
| T1 Foundation | Sonnet | – | root config, `web/` skeleton, `db/`, `docker-compose.yml` (postgres + web), `/api/health`, layout + home page linking the three screens | `docker compose up` with no `.env` → http://localhost:3000 loads; health shows `db: true`, keys false; seed loads 30 products |
| T1b Catalog to 30 | Haiku | – | `data/catalog.json` only | 30 products (add 3 common Chennai kirana items in the same shape, Tamil + Tanglish aliases); valid JSON |
| T2 Counter | Sonnet | T1 | `web/app/counter/**` (except `voice-panel.tsx`), `web/app/api/counter/**`, `web/lib/{resolve,bill,upi,events,words}.ts` | Typed "rendu kilo ponni rice", "oru Aashirvaad atta", "atta vendam", "bill pannu", "paid" builds the bill, shows the QR, saves the sale, reduces stock, shows the low-stock alert; "Puriyala" for unknown text; reset works |
| T3 Voice | Sonnet | T1 | `agent/**`, `web/app/api/livekit/**`, `web/app/counter/voice-panel.tsx`, compose services `livekit` + `agent` | With keys: speaking at /counter adds items and the agent speaks Tamil replies; without keys: panel shows "Voice key not set", worker exits cleanly or idles, compose stays up |
| T4 Restock | Sonnet | T1 | `web/app/merchant/**`, `web/app/distributor/**`, `web/app/api/{merchant,a2a,distributor}/**`, `web/lib/restock/**` | "Run restock check" → both distributor agents quote over A2A, bargaining within floor, best offer per item with reason, mandate bar, Approve → Chennai order placed, Sri Balaji order waits for his approve/reject; works with LLM off (data prices) |
| T5 Docs + env | Haiku | T2, T3, T4 | `README.md`, `.env.example` | README: what, run, keys optional and where, screens; `.env.example` lists every env var read in code with empty values |
| T6 Deploy | Sonnet + orchestrator | T5, user keys | root `livekit.toml`, root `Dockerfile` (agent), `DEPLOY.md` | Live URL loads; agent deployed to LiveKit Cloud |
| T7 Smoke | Haiku | T2 | `scripts/smoke.sh` | Script runs the typed happy path against a URL and prints PASS/FAIL per step |

Gaps after submission: credit book ("Kumar account-la podu" + balance), customer stock check with substitute as its
own flow, push-to-talk toggle.

## Schedule (IST, 30 Nov)

| Time | Wave |
|---|---|
| 12:55–13:45 | T1 + T1b |
| 13:45–15:45 | T2, T3, T4 in parallel |
| 15:45–16:30 | Merge, T5 + T7, fresh-clone test |
| 16:30–17:30 | T6 deploy (needs your Sarvam + LiveKit keys and Vercel/Neon login) |
| 17:30–20:00 | Demo video, deck PDF (you) |
| by 21:00 | Submit |

## Branches

`main` is protected by habit: each task works in `.worktrees/<ID>` on branch `task/<ID>-<slug>`, commits there, and
the orchestrator merges into `main` and pushes.

## Round 3: voice-first counter and owner modes, themes (30 Nov, from 14:40 IST)

Mock (signed off): https://claude.ai/artifact/QABA71uz4xezGhuU3en5AE (boards: counter, owner mode, browse).

```
 /counter  (shopper)                       /owner  (merchant)            /browse (tables, tap only)
 bill lines build → "bill pannu" → QR       changes build → "approve      stock table, today's bills
 → paid ✓ → low-stock alert                 pannu" → read-back → saved ✓
 questions: none                            questions → one answer card
 Same shell on both: device view (soundbox | mobile | tablet) + theme (day | night | classic) + mic state strip
 Hear ▸ Understand ▸ Act ▸ Speak, driven by LiveKit agent state (lk.agent.state) or the typed path
```

Rules from Round 1 still hold (no keys needed, typed path works without LLM, smallest change, commit per step).
Models: Sonnet builds, Haiku for docs and smoke. No Opus for development.

### Owner backend contract (T8)

Table `owner_changes`: id serial, kind text ('stock' | 'price' | 'restock'), sku text null, title text, qty integer
null, price_before numeric null, price_after numeric null, stock_before integer null, amount numeric default 0,
run_id integer null, status text default 'draft' ('draft' | 'applied' | 'cancelled'), created_at timestamptz.
Owner phase in settings `owner_phase` ('edit' | 'confirm' | 'saved'); last answer card in settings `owner_card`.
Owner messages use `messages.channel = 'owner'`.

```ts
type Card = { kind: "item" | "low" | "sales"; title: string; big: string; sub: string; tag?: string;
              tone?: "ok" | "warn" | "bad"; rows: { label: string; value: string; tone?: "warn" | "bad" }[] };
type Change = { id: number; kind: "stock" | "price" | "restock"; sku: string | null; title: string;
                label: string;   // "+20 kg", "₹70 → ₹74", "₹3,330"
                detail: string;  // "3 kg → 23 kg", "Corrected from ₹72", "Chennai Wholesale ₹2,890 · Sri Balaji ₹440"
                amount: number };
```

| Method + path | Body / query | Returns |
|---|---|---|
| GET `/api/owner/state?since=` | message id | `{ phase, changes: Change[], spend: { draft, used, limit }, card: Card \| null, messages }` (page polls 1 s) |
| GET `/api/owner/item?q=` | item text | `{ card }` item card (stock, days left, price, missed asks); also saved as `owner_card` |
| GET `/api/owner/low` | | `{ card }` running-low card (out first, then by days left, max 5) |
| GET `/api/owner/sales` | | `{ card }` today: total, bills, average, top 3 items, missed asks this week |
| POST `/api/owner/changes` | `{ kind: "stock", sku, qty }` | `{ changes, phase }` adds to the draft stock line for that sku (merges) |
| POST `/api/owner/changes` | `{ kind: "price", sku, price }` | replaces any draft price line for that sku ("Corrected from ₹X" when replacing) |
| POST `/api/owner/changes` | `{ kind: "restock" }` | starts a restock run, waits for review, adds one draft line with the run total and run_id |
| POST `/api/owner/undo` | `{ id? }` | removes that draft line, or the last one |
| POST `/api/owner/review` | | `{ phase: "confirm", readBack: string, changes, spend }` |
| POST `/api/owner/approve` | | applies all drafts in one transaction (stock += qty, price set, restock run approved), phase `saved` |
| POST `/api/owner/cancel` | | back to `edit` from `confirm`; drafts kept |
| POST `/api/owner/text` | `{ text }` | `{ reply, ...state }` deterministic, no LLM (see words below) |
| POST `/api/owner/reply` | `{ role, text }` | `{ ok }` agent posts transcripts |
| POST `/api/owner/reset` | | `{ ok }` clears drafts, card, phase, owner messages |

Typed owner words (deterministic path): `<item> evlo irukku / irukka / stock` → item card; `<item> <n> (kilo) vandhuchu /
vanthuchu / add` → stock; `<item> (kilo|vilai|price|rate) <n> (rupees|rubai|ரூபா)` → price; `thappu <n>` → correct the
last line to n; `thappu` alone → undo last; `kammi / low stock` → low card; `restock` → restock line; `sales / vyabaram`
→ sales card; `approve` → review; yes words while phase is `confirm` → approve; `vendam` while `confirm` → cancel.
Any new reply strings go in `data/shop.json` under `voice.ownerReplies`; owner words under `voice.ownerWords`.

### Voice agent contract (T9)

`GET /api/livekit/token?mode=owner|counter` (default counter): room `owner-xxxx` or `counter-xxxx`, same agent name.
The agent picks OwnerAgent when the room name starts with `owner-`: owner instructions, owner tools that call
`/api/owner/*`, transcripts to `/api/owner/reply`, greeting `voice.ownerGreeting`. Owner tools: check_item, low_stock,
sales_today, add_stock, set_price, undo_change, restock, review_changes, approve_changes, cancel_review. Questions
answer at once; changes go to the draft and are only saved by approve_changes after the owner says yes to the
read-back. The UI reads `lk.agent.state` (listening | thinking | speaking) from the agent participant's attributes.

### UI contract (T10, T11)

- Themes: `data-theme` on `<html>`: `day` (default, light), `night` (indigo #0e1b3d + marigold #ffb627), `classic`
  (navy #002e6e + cyan #00baf2). All colours are CSS variables in `web/app/globals.css`; components use only variables.
  Default from `shop.json brand.theme`; `?theme=` and a switcher override it (localStorage).
- Device view: `?view=soundbox|mobile|tablet` plus a switcher; default tablet above 900 px, mobile below.
- Shared pieces in `web/app/ui/`: theme + view switcher bar, device frame, voice strip (mic button, state word, wave,
  Hear ▸ Understand ▸ Act ▸ Speak), list lines, answer card, confirm overlay, done overlay, typed input.
- Fonts: Space Grotesk (figures, titles) + Inter (text), via `next/font/google`.

| ID | Model | Depends on | Owns | Done when |
|---|---|---|---|---|
| T8 Owner API | Sonnet | – | `web/app/api/owner/**`, `web/lib/owner.ts`, schema addition, `data/shop.json` owner keys | Typed owner script (below) works by curl |
| T9 Owner voice | Sonnet | contract | `agent/**`, `web/app/api/livekit/**` | `tsc` passes; owner room picks owner tools; counter unchanged |
| T10 Shell + counter | Sonnet | – | `web/app/globals.css`, `web/app/layout.tsx`, `web/app/page.tsx`, `web/app/ui/**`, `web/app/counter/**` | Counter in 3 views × 3 themes, voice strip, QR + paid overlays, typed path unchanged |
| T11 Owner + browse pages | Sonnet | T8, T10 | `web/app/owner/**`, `web/app/browse/**`, `/merchant` redirect to `/owner` | Owner page in 3 views × 3 themes; browse tables |
| T12 Docs + smoke | Haiku | T11 | `README.md`, `scripts/smoke.sh` | README screens updated; smoke covers the owner typed script |

Owner typed script: `toor dal evlo irukku` → item card · `ponni rice 20 kilo vandhuchu` → stock line ·
`ponni rice kilo 72` → price line (₹72 a kilo × 5 kg) · `ponni rice 5 kg vilai 340` → corrected · `thappu 345` → corrected · `enna stock kammi` → low card · `restock` →
restock line · `approve` → confirm · `aama` → saved, stock and price changed · `innaiku sales` → sales card.
