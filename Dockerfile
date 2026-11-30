# Multi-arch (amd64, arm64, arm/v7) — build with docker-bake.hcl or buildx.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
RUN npm ci --legacy-peer-deps

FROM deps AS builder
COPY prisma ./prisma
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN groupadd -g 1001 slipnote && useradd -u 1001 -g slipnote slipnote
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/node_modules/tsx ./node_modules/tsx
RUN mkdir -p /data/print-jobs && chown -R slipnote:slipnote /data
USER slipnote
EXPOSE 43123
ENV PORT=43123
ENV HOSTNAME=0.0.0.0
CMD ["node", "server.js"]