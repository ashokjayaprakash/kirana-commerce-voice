#!/bin/sh
# Idempotent: apply schema, seed products only if empty, then start the server.
cd /app/web
for i in 1 2 3 4 5 6 7 8 9 10; do
  ./node_modules/.bin/tsx ../db/seed.ts --if-empty && break
  echo "seed failed, retrying ($i)"; sleep 2
done
exec ./node_modules/.bin/next start -p 3000
