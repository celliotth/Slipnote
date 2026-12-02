# Multi-arch (amd64, arm64, arm/v7) — build with docker-bake.hcl or buildx.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages ./packages
# prisma/ must exist before npm ci: the postinstall hook runs `prisma generate`.
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --legacy-peer-deps

FROM deps AS builder
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Writable HOME for npm/npx/prisma when running as the non-root user.
ENV HOME=/tmp
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN groupadd -g 1001 slipnote && useradd -u 1001 -g slipnote slipnote
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/src ./src
COPY --from=builder /app/tsconfig.json /app/package.json ./
# Full node_modules so the project's *pinned* prisma CLI, tsx and seed deps are
# available (`npm run db:seed`, `node node_modules/prisma/build/index.js migrate deploy`).
COPY --from=builder /app/node_modules ./node_modules
RUN mkdir -p /data/print-jobs && chown -R slipnote:slipnote /data
USER slipnote
EXPOSE 43123
ENV PORT=43123
ENV HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
