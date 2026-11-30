# Deploy

Targets: web on Vercel, Postgres on Neon, voice agent on LiveKit Cloud (`kirana-voice-cloud`).
Run these from the main checkout (repo root). Nothing here has been run yet.

## Facts
- Vercel project **root directory is `web`**. Keep "Include files outside the root directory" **enabled**
  (web imports `../data`, and the pnpm workspace + lockfile live at the repo root). Framework: Next.js (auto-detected).
- The DB schema is the TS module `web/lib/schema.ts`. On the first request `/api/health` or `/api/counter/state` applies it
  and seeds an empty database once per process (`web/lib/ensure-db.ts`). No manual migration.
- `web/lib/db.ts` uses TLS for any non-local host, `max: 3`, `prepare: false` (Neon pooler safe).
- The agent is built from the root `Dockerfile` with the repo root as context; `livekit.toml` at the root names it `kirana-voice-cloud`.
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

## 2. LiveKit Cloud agent (done on 30 Nov: agent CA_jPVw7g8R5Pwv, region ap-south)
`lk cloud auth` needs an interactive terminal; the project can instead be registered from `.env` without printing it:
```
( set -a; . ./.env; set +a; lk project add kirana-commerce-voice --url "$LIVEKIT_URL" \
  --api-key "$LIVEKIT_API_KEY" --api-secret "$LIVEKIT_API_SECRET" --default )
```
Secrets stored on the agent: SARVAM_API_KEY, AGENT_KEY, WEB_URL (set once at create; LIVEKIT_* are injected).
`livekit.toml` holds the project subdomain and agent id.

Deploy code changes with `scripts/deploy-agent.sh`. The lk CLI builds from one folder whose package.json lists
`@livekit/agents` (the repo root does not), and `--image` is Enterprise only, so the script bundles `agent/` +
`data/shop.json` into a temp folder with its own Dockerfile and runs `lk agent deploy` on it.
Secret change: `lk agent update-secrets --id CA_jPVw7g8R5Pwv --secrets WEB_URL=...`.

`docker compose` always uses the bundled local LiveKit and the local agent (`kirana-voice-local`), whatever `.env` says.
The LiveKit Cloud keys in `.env` are used only by the cloud agent deploy and Vercel (`kirana-voice-cloud`), so the two never share sessions.

## 3. Check
```
lk agent status .
lk agent logs .                    # expect worker registered, name kirana-voice-cloud
curl -s $WEB_URL/api/health        # {"ok":true,"db":true,"keys":{...true}}
scripts/smoke.sh $WEB_URL          # all PASS
```
- [ ] `/api/health` shows `db: true` (first call seeds Neon, 30 products)
- [ ] `keys.sarvam` and `keys.livekit` true
- [ ] `/counter`, `/merchant`, `/distributor/sri-balaji` load
- [ ] Merchant restock run completes (A2A calls its own origin)
- [ ] Open `/counter`, start voice: agent joins the room (`lk agent logs`), tool calls reach `$WEB_URL` with the agent key
