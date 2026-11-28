# syntax=docker/dockerfile:1
# Smart Support Desk — Next.js app image (self-hosted bonus).
# Multi-stage, standalone output, runs as a non-root user. No secrets at build time:
# everything is read at runtime from the stack env (DATA_BACKEND, DATABASE_URL, BETTER_AUTH_*, N8N_*).
ARG NODE_IMAGE=node:24.22.2-alpine3.23

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN mkdir -p public && npm run build

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# db-migrate service (node scripts/db-migrate.mjs, uses the traced `pg`) and the admin helper
# (docker exec -i app node scripts/create-staff.mjs ...). Schema files: db/NNN_*.sql.
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/db ./db
# Uploaded files (P5 photos) live in a named volume mounted here.
RUN mkdir -p /app/uploads && chown nextjs:nodejs /app/uploads
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "server.js"]
