# LiveKit Cloud / compose voice agent. Build context is the repo root (data/ is needed at runtime).
FROM node:24-slim
# rtc-node verifies TLS against the system CA store, which slim images lack
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
COPY web/package.json web/
COPY agent/package.json agent/
# local-inference build script is not needed; pnpm exits 1 on ignored builds
RUN pnpm install --no-frozen-lockfile --filter agent... ; test -x agent/node_modules/.bin/tsx
COPY data data
COPY agent agent
WORKDIR /app/agent
ENV NODE_ENV=production
CMD ["./node_modules/.bin/tsx", "src/main.ts", "start"]
