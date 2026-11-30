#!/usr/bin/env bash
# Deploy the voice agent to LiveKit Cloud. The lk CLI builds from one folder whose package.json lists
# @livekit/agents, so this bundles agent/ + data/shop.json into a temp folder with its own Dockerfile.
# Secrets (SARVAM_API_KEY, AGENT_KEY, WEB_URL) are already stored on the agent; see DEPLOY.md.
set -euo pipefail
cd "$(dirname "$0")/.."
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -R agent/src agent/package.json agent/tsconfig.json "$STAGE/"
mkdir "$STAGE/data" && cp data/shop.json "$STAGE/data/"
cp livekit.toml "$STAGE/"
cat > "$STAGE/Dockerfile" <<'EOF'
FROM node:24-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY . .
ENV NODE_ENV=production
CMD ["./node_modules/.bin/tsx", "src/main.ts", "start"]
EOF
printf 'node_modules\n' > "$STAGE/.dockerignore"
LK_NO_SKILLS_PROMPT=1 lk agent deploy "$STAGE"
