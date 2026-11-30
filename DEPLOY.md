# Deploy

Targets: web on Vercel, Postgres on Neon, voice agent on LiveKit Cloud (`kirana-counter`).
Run these from the main checkout (repo root). Nothing here has been run yet.

## Facts
- Vercel project **root directory is `web`**. Keep "Include files outside the root directory" **enabled**
  (web imports `../data`, and the pnpm workspace + lockfile live at the repo root). Framework: Next.js (auto-detected).
- The DB schema is the TS module `web/lib/schema.ts`. On the first request `/api/health` or `/api/counter/state` applies it
  and seeds an empty database once per process (`web/lib/ensure-db.ts`). No manual migration.
- `web/lib/db.ts` uses TLS for any non-local host, `max: 3`, `prepare: false` (Neon pooler safe).
- The agent is built from the root `Dockerfile` with the repo root as context; `livekit.toml` at the root names it `kirana-counter`.
- Restock/A2A self-calls use the request origin, so preview and prod URLs both work.

## 1. Vercel + Neon
```
vercel login
vercel link --yes --project kirana-commerce-voice      # creates the project; run from the repo root
# set root directory = web (dashboard: Settings > General > Root Directory, keep "Include files outside the root directory" on)
# or via API: vercel project inspect, then PATCH rootDirectory; the dashboard is the reliable way
```
Neon: add it from the dashboard (Project > Storage > Create Database > Neon, connect to all environments). This injects
`DATABASE_URL` (plus `POSTGRES_URL*`). CLI alternative: `vercel integration add neon`. Confirm with `vercel env ls`.

Env vars (values from the main checkout `.env`; pipe each in, never echo them):
```
for v in SARVAM_API_KEY LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET AGENT_KEY; do
  grep "^$v=" .env | cut -d= -f2- | vercel env add $v production
done
# optional: LIVEKIT_PUBLIC_URL (browser-facing wss:// URL if different from LIVEKIT_URL)
vercel deploy --prod
```
Note the production URL (call it `$WEB_URL`, e.g. https://kirana-commerce-voice.vercel.app).

## 2. LiveKit Cloud agent
```
lk cloud auth                      # user, browser login; pick the project
lk agent create --region <region> \
  --secrets-file .env \
  --secrets WEB_URL=$WEB_URL \
  .                                # working dir = repo root (livekit.toml + Dockerfile)
```
- `--secrets-file .env` carries SARVAM_API_KEY and AGENT_KEY; add `--ignore-empty-secrets` if other keys are blank.
  LIVEKIT_* are injected by LiveKit Cloud (the same names in the file are fine). To be strict, use a file with only
  SARVAM_API_KEY and AGENT_KEY instead of `.env`.
- `--secrets WEB_URL=...` wins over the file, so no WEB_URL is needed in `.env`.
- `lk agent create` writes the real `id` and `subdomain` into `livekit.toml`; commit that.
- Later code changes: `lk agent deploy .`. Secret change: `lk agent update --secrets WEB_URL=... .`

## 3. Check
```
lk agent status .
lk agent logs .                    # expect worker registered, name kirana-counter
curl -s $WEB_URL/api/health        # {"ok":true,"db":true,"keys":{...true}}
scripts/smoke.sh $WEB_URL          # all PASS
```
- [ ] `/api/health` shows `db: true` (first call seeds Neon, 30 products)
- [ ] `keys.sarvam` and `keys.livekit` true
- [ ] `/counter`, `/merchant`, `/distributor/sri-balaji` load
- [ ] Merchant restock run completes (A2A calls its own origin)
- [ ] Open `/counter`, start voice: agent joins the room (`lk agent logs`), tool calls reach `$WEB_URL` with the agent key
