FROM node:20-slim AS base
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# DATABASE_URL is only needed so `prisma generate` (inside `npm run build`) can resolve
# env("DATABASE_URL"); build no longer migrates, so nothing writes a DB at build time.
ENV DATABASE_URL="file:/app/data/build.db"
RUN npm run build
# Bundle the seed into ONE plain-node artifact. The standalone runner ships a slim, TRACED
# node_modules WITHOUT tsx/esbuild (or raw src/), so `tsx prisma/seed.ts` cannot run there.
# esbuild inlines src/lib/* into a single CJS file; @prisma/client stays external (it is
# present in the runner's node_modules), so runtime seeding needs only `node dist/seed.cjs`.
# (esbuild is available transitively via tsx in the full build-stage node_modules.)
RUN npx esbuild prisma/seed.ts --bundle --platform=node --format=cjs --external:@prisma/client --outfile=dist/seed.cjs

FROM base AS runner
ENV NODE_ENV=production
# Bind to all interfaces. Next's standalone server does `hostname = process.env.HOSTNAME
# || '0.0.0.0'`, and a container auto-sets HOSTNAME to its container ID — so without this
# the server binds to that ID instead of 0.0.0.0 and Railway's proxy can't reach it (local
# `docker run` masks this because port-forwarding hits the container IP regardless). This is
# the canonical Next-standalone-in-Docker fix; PORT is left unset so Railway can inject it.
ENV HOSTNAME=0.0.0.0
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist
# Full node_modules from the builder — includes the generated Prisma client + query engine
# (.prisma, the linux binary `prisma generate` produced INSIDE this image) AND the prisma
# CLI's ENTIRE dependency closure. Hand-picking {prisma,@prisma,.prisma} left the CLI unable
# to resolve `effect` (a transitive dep of @prisma/config) at runtime → `migrate deploy`
# crashed on boot. The standalone traced node_modules is a strict subset of this, so
# overlaying the full tree keeps the app + CLI + bundled seed all working. (Bigger image;
# correctness over size for a single-instance deploy. `prisma` is a devDep, so we can't
# `--omit=dev`.)
COPY --from=builder /app/node_modules ./node_modules
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh
EXPOSE 3000
CMD ["./docker-entrypoint.sh"]
