# syntax=docker/dockerfile:1.12

# One Dockerfile for all four images. cloud-docker-compose.yml picks each one by `target`.
#
# - api and workers share one builder: one `pnpm install` and one compile of the internal
#   packages. Their production node_modules come from a stage that only depends on the
#   lockfile, so a code-only deploy reuses that layer, and both images share it.
# - pwa and admin share another builder. Vite bundles the internal packages from source
#   (their "source" export condition), so the frontends never compile them.
#
# BuildKit runs a stage that several targets share only once per build.

FROM node:26-alpine AS base
ENV PNPM_HOME="/pnpm" \
    PATH="/pnpm:$PATH" \
    CI=true \
    TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.32.1 turbo@2.8.13 && npm cache clean --force
WORKDIR /app

# Pinned Doppler CLI (a single static binary) instead of the curl install script
FROM dopplerhq/cli:3.77.1 AS doppler

# Two pruned workspaces: one for the servers, one for the frontends.
FROM base AS prepare
COPY . .
RUN turbo prune api workers --docker --out-dir out/server \
    && turbo prune pwa admin --docker --out-dir out/web

# ---------------------------------------------------------------------------
# api + workers
# ---------------------------------------------------------------------------

FROM base AS server-builder
COPY --from=prepare /app/out/server/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY --from=prepare /app/out/server/full/ .

# TURBO_TOKEN is a build secret so it never shows up in logs or cache metadata
ARG TURBO_TEAM
RUN --mount=type=secret,id=turbo_token,env=TURBO_TOKEN \
    pnpm exec turbo run build --filter=api --filter=workers \
    && mkdir /runtime \
    && cp -R apps packages /runtime/ \
    && find /runtime -name node_modules -type d -prune -exec rm -rf {} +

# Production dependencies only. This stage depends on package.json files and the lockfile,
# not on source, so a code-only deploy reuses its (large) node_modules layer as is.
FROM base AS server-prod-deps
COPY --from=prepare /app/out/server/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --store-dir /pnpm/store

# Shared by the api and workers images, so its layers are written once.
FROM node:26-alpine AS server-runtime
RUN apk add --no-cache tini
COPY --from=doppler /bin/doppler /usr/local/bin/doppler
# Fail at build time, not at container start, if the binary is missing or built for another platform.
RUN doppler --version
WORKDIR /app
ENV NODE_ENV=production
# node_modules (root and per-package symlinks) and package.json files, from the deps-only stage
COPY --from=server-prod-deps /app ./
# Source and compiled dist, without node_modules
COPY --from=server-builder /runtime/packages ./packages

FROM server-runtime AS api
COPY --from=server-builder /runtime/apps/api ./apps/api
COPY --chmod=755 apps/api/entrypoint.sh /entrypoint.sh
USER node
EXPOSE 3001
ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]

FROM server-runtime AS workers
COPY --from=server-builder /runtime/apps/workers ./apps/workers
USER node
WORKDIR /app/apps/workers
EXPOSE 3002
# Doppler only when a service token is provided; otherwise plain container env.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["sh", "-c", "if [ -n \"$DOPPLER_TOKEN\" ]; then exec doppler run -- node dist/index.js; else exec node dist/index.js; fi"]

# ---------------------------------------------------------------------------
# pwa + admin (static Vite bundles; VITE_* / NEXT_PUBLIC_* are baked in at build time)
# ---------------------------------------------------------------------------

FROM base AS web-builder
COPY --from=doppler /bin/doppler /usr/local/bin/doppler
RUN doppler --version
COPY --chmod=755 docker/build-frontend.sh /usr/local/bin/build-frontend

COPY --from=prepare /app/out/web/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY --from=prepare /app/out/web/full/ .

# Build ARGs are visible to RUN as env vars (so Vite sees them) without being persisted in an image.
# Doppler values win when a token is set; these are the fallbacks for builds without Doppler.
#
# Build secrets don't change the cache key, so two ARGs do it for Doppler:
# DOPPLER_ENABLED (set by compose when a token is configured) rebuilds when Doppler is turned on or off,
# and bumping DOPPLER_CONFIG_VERSION rebuilds after a token or Doppler value change.
# DOPPLER_TOKEN is the old build-arg form of the token, declared only so it can be rejected.

FROM web-builder AS pwa-build
ARG NEXT_PUBLIC_PWA_URL=
ARG VITE_API_URL=
ARG VITE_REALTIME_URL=
ARG NEXT_PUBLIC_DONATE_URL=
ARG VITE_VAPID_PUBLIC_KEY=
ARG VITE_RYBBIT_SCRIPT_URL=
ARG VITE_RYBBIT_SITE_ID=
ARG TURBO_TEAM
ARG DOPPLER_ENABLED=
ARG DOPPLER_CONFIG_VERSION=
ARG DOPPLER_TOKEN
RUN if printenv DOPPLER_TOKEN >/dev/null; then \
      echo "DOPPLER_TOKEN is now a build secret. Use --secret id=doppler_token,env=DOPPLER_TOKEN, not --build-arg." >&2; \
      exit 1; \
    fi
RUN --mount=type=secret,id=doppler_token,env=DOPPLER_TOKEN \
    --mount=type=secret,id=turbo_token,env=TURBO_TOKEN \
    build-frontend pwa

FROM web-builder AS admin-build
ARG VITE_API_URL=
ARG NEXT_PUBLIC_PWA_URL=
ARG NEXT_PUBLIC_ADMIN_URL=
ARG TURBO_TEAM
ARG DOPPLER_ENABLED=
ARG DOPPLER_CONFIG_VERSION=
ARG DOPPLER_TOKEN
RUN if printenv DOPPLER_TOKEN >/dev/null; then \
      echo "DOPPLER_TOKEN is now a build secret. Use --secret id=doppler_token,env=DOPPLER_TOKEN, not --build-arg." >&2; \
      exit 1; \
    fi
RUN --mount=type=secret,id=doppler_token,env=DOPPLER_TOKEN \
    --mount=type=secret,id=turbo_token,env=TURBO_TOKEN \
    build-frontend admin

FROM nginxinc/nginx-unprivileged:1.27-alpine AS admin
COPY apps/admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=admin-build /app/apps/admin/dist /usr/share/nginx/html
EXPOSE 3004
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3004/healthz || exit 1

FROM nginxinc/nginx-unprivileged:1.27-alpine AS pwa
COPY apps/pwa/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=pwa-build /app/apps/pwa/dist /usr/share/nginx/html
# Archive of previous builds' hashed assets (mount a volume here to keep them
# across deploys). Owned by the unprivileged nginx user so the entrypoint
# script can write it.
USER root
RUN mkdir -p /var/cache/tab-assets/assets && chown -R 101:101 /var/cache/tab-assets
COPY --chmod=755 apps/pwa/docker/retain-assets.sh /docker-entrypoint.d/40-retain-assets.sh
USER 101
EXPOSE 3003
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3003/healthz || exit 1
