# Three stages: `base` pins pnpm, `build` runs `astro build` with every dev
# tool, `runtime` ships only prod deps plus the built server, run as a
# non-root user.

FROM node:26.15.1-trixie-slim AS base
# Install pnpm (version from `packageManager`) into the image now, in a
# world-readable place. Otherwise corepack downloads it on first use, which
# the non-root runtime user can't do offline or without a writable home.
ENV COREPACK_HOME=/opt/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# Node 26 images no longer ship corepack.
RUN npm install -g corepack@0.37.0 && corepack enable
WORKDIR /app
# --chmod: pnpm 12 writes pnpm-lock.yaml as 0600 on the host, and `pnpm start`
# reads it as the non-root user.
COPY --chmod=644 package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install

# Full install and `astro build`; only dist/ leaves this stage.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# Prod deps plus the built server, and nothing else.
FROM base AS runtime
# tini as PID 1 forwards `docker stop`'s SIGTERM to node; node as PID 1 would
# ignore it (no handler) and get SIGKILLed after the stop timeout.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*
RUN pnpm install --frozen-lockfile --prod && rm -rf /root/.cache /root/.local/share/pnpm
COPY --from=build /app/dist dist
# Applied by the image CMD (scripts/migrate.mjs) before the server listens.
COPY drizzle drizzle
COPY scripts/migrate.mjs scripts/migrate.mjs
# Online backup and restore, run with `docker compose exec` (docs/operations.md).
COPY scripts/backup.mjs scripts/backup.mjs
# Owner-run production pull (docs/operations.md). Every module it imports must be here:
# remote-config.mjs reads cloudflare.config.ts as text; it loads e2e-cloudflare.mjs (and so the
# test credentials in e2e/constants.ts) only inside assertProductionBuild, which the pull never
# calls, so neither file ships. Nothing here runs at startup.
COPY scripts/pull-prod.mjs scripts/pull-prod-api.mjs scripts/remote-config.mjs scripts/
COPY cloudflare.config.ts cloudflare.config.ts
# uid/gid 65532 is the distroless "nonroot" id; it avoids typical host users.
RUN groupadd --system --gid 65532 app \
 && useradd --system --uid 65532 --gid app --home-dir /app --shell /usr/sbin/nologin app \
 && mkdir -p /data /backups && chown app:app /data /backups
USER app
# pnpm 12 runs an install before every script when it thinks node_modules is
# stale. The non-root user can't write node_modules, and the runtime must
# never install, so turn the check off.
ENV pnpm_config_verify_deps_before_run=false
ENV NODE_ENV=production DATA_DIR=/data BACKUP_DIR=/backups PORT=4321 HOST=0.0.0.0
EXPOSE 4321
# Same commands as `pnpm start` (migrate, then serve), run directly: pnpm 12
# wraps scripts in a watchdog that SIGKILLs the process group, so node never
# shuts down cleanly. `exec` makes node tini's direct child.
ENTRYPOINT ["tini", "--"]
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node dist/server/entry.mjs"]
