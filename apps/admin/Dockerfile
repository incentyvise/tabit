# syntax=docker/dockerfile:1.12

FROM node:26-alpine AS base
ENV PNPM_HOME="/pnpm" \
    PATH="/pnpm:$PATH" \
    CI=true \
    TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.32.1 turbo@2.8.13 && npm cache clean --force
WORKDIR /app

# Pinned Doppler CLI (a single static binary) instead of the curl install script
FROM dopplerhq/cli:3.77.1 AS doppler

# Stage 1: Prune monorepo for admin only
FROM base AS prepare
COPY . .
RUN turbo prune admin --docker

# Stage 2: Install dependencies + build (Vite bakes VITE_* / NEXT_PUBLIC_* at build time)
FROM base AS builder
COPY --from=doppler /bin/doppler /usr/local/bin/doppler
# Fail here, not at deploy time, if the binary is missing or built for another platform.
RUN doppler --version

COPY --from=prepare /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY --from=prepare /app/out/full/ .

# Prefer Doppler (the doppler_token build secret). Fallback build args for local builds without Doppler.
# Build ARGs are exported to RUN as env vars (so Vite sees them) without being persisted in an image.
ARG VITE_API_URL=
ARG NEXT_PUBLIC_PWA_URL=
ARG NEXT_PUBLIC_ADMIN_URL=
ARG TURBO_TEAM
# Build secrets don't change the cache key, so these two ARGs do it for Doppler:
# DOPPLER_ENABLED (set by compose when a token is configured) rebuilds when Doppler is turned on or off,
# and bumping DOPPLER_CONFIG_VERSION rebuilds after a token or Doppler value change.
ARG DOPPLER_ENABLED=
ARG DOPPLER_CONFIG_VERSION=
# The old build-arg form of the token. Declared only so it can be rejected below.
ARG DOPPLER_TOKEN

RUN if printenv DOPPLER_TOKEN >/dev/null; then \
      echo "DOPPLER_TOKEN is now a build secret. Use --secret id=doppler_token,env=DOPPLER_TOKEN, not --build-arg." >&2; \
      exit 1; \
    fi

# DOPPLER_TOKEN and TURBO_TOKEN are build secrets: never printed in the log or kept in cache metadata.
RUN --mount=type=secret,id=doppler_token,env=DOPPLER_TOKEN \
    --mount=type=secret,id=turbo_token,env=TURBO_TOKEN \
    if [ -n "$DOPPLER_ENABLED" ] && [ -z "$DOPPLER_TOKEN" ]; then \
      echo "DOPPLER_ENABLED is set but the doppler_token build secret is empty." >&2; \
      exit 1; \
    fi; \
    if [ -n "$DOPPLER_TOKEN" ]; then \
      doppler run -- pnpm exec turbo build --filter=admin...; \
    else \
      pnpm exec turbo build --filter=admin...; \
    fi

# Stage 3: Production (static)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS prod

COPY apps/admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/admin/dist /usr/share/nginx/html

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3004/healthz || exit 1
