# Build context is the repo root (so data/ and db/ are available).
FROM node:24-alpine
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=development
COPY package.json pnpm-workspace.yaml ./
COPY web/package.json web/
COPY agent/package.json agent/
RUN pnpm install --no-frozen-lockfile
COPY data data
COPY db db
COPY web web
RUN pnpm --filter web build
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["sh", "/app/web/entrypoint.sh"]
