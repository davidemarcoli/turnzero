# syntax=docker/dockerfile:1.7

# ---------- base ----------
FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

# ---------- deps ----------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---------- build ----------
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# ---------- runtime ----------
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL=file:/data/turnzero.db
WORKDIR /app

RUN groupadd --system --gid 1001 turnzero \
 && useradd --system --uid 1001 --gid turnzero --no-create-home turnzero \
 && mkdir -p /data && chown turnzero:turnzero /data

COPY --from=build --chown=turnzero:turnzero /app/.next/standalone ./
COPY --from=build --chown=turnzero:turnzero /app/.next/static ./.next/static
COPY --from=build --chown=turnzero:turnzero /app/public ./public
COPY --from=build --chown=turnzero:turnzero /app/drizzle ./drizzle

USER turnzero
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Database migrations run automatically on start (src/instrumentation.ts).
CMD ["node", "server.js"]
