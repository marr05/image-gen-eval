#!/usr/bin/env bash
set -e
# The data volume holds the SQLite DB and live-run images (served via /api/run-images).
# seed/ images are baked into the image at /app/public/generated/seed (static, no volume).
mkdir -p /app/data/run-images

# Invoke CLIs via their package entry files (node <path>) rather than `npx`: the standalone
# runner's node_modules is a traced subset WITHOUT .bin symlinks, so `npx prisma` may not
# resolve. Run migrations FIRST — under `set -e`, a migrate failure aborts here, before we
# ever trust the row count below.
node node_modules/prisma/build/index.js migrate deploy

# Seed only when the DB is empty (the seed is also idempotent by prompt name). Because
# migrate ran above under set -e, reaching this line means the DB is migrated and reachable,
# so the count is trustworthy: exit 0 => has prompts (skip), exit 7 => empty (seed). A count
# in an `if` condition returning non-zero does NOT trip set -e, so this is safe.
if node -e "const{PrismaClient}=require('@prisma/client');new PrismaClient().prompt.count().then(c=>process.exit(c===0?7:0)).catch(()=>process.exit(7))"; then
  echo "[entrypoint] prompts already present — skipping seed"
else
  echo "[entrypoint] empty database — running seed"
  node dist/seed.cjs
fi

exec node server.js
