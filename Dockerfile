# syntax=docker/dockerfile:1

# Dependencies, from the lockfile.
FROM node:trixie-slim AS deps
WORKDIR /app

COPY ./package.json ./package-lock.json ./
RUN npm ci --ignore-scripts

# The build. next.config.ts sets `output: "standalone"`, which produces a
# server with only the modules it needs.
FROM node:trixie-slim AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY ./ .

ENV NEXT_TELEMETRY_DISABLED=1

# The path prefix the app is served under is fixed at build time. Pass
# --build-arg BASE_URL=/monitor to serve it under /monitor.
ARG BASE_URL=/
ENV BASE_URL=${BASE_URL}

RUN npm run build

# The image that runs: the standalone server and the static files, without
# the source tree or the full node_modules.
FROM node:trixie-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

# Run as an unprivileged user.
RUN groupadd --system --gid 1001 nodejs \
 && useradd  --system --uid 1001 --gid nodejs nextjs

# The project has no public/ directory. If one is added, copy it here too.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER 1001
EXPOSE 3000

# The standalone server's entry point. `npm start` would not work here: it
# needs the full node_modules.
CMD ["node", "server.js"]
