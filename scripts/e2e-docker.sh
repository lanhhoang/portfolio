#!/usr/bin/env bash
# Run the e2e suite inside the Playwright container (docker or podman).
# Arguments go straight to Playwright: `pnpm e2e:docker --list`.
# Made for Docker Desktop on macOS; on a Linux host run `pnpm e2e` instead
# (the container runs as root and would leave root-owned files in tmp/ and dist).
set -euo pipefail

cd "$(dirname "$0")/.."

tool=""
for candidate in docker podman; do
  if command -v "$candidate" >/dev/null 2>&1; then
    tool="$candidate"
    break
  fi
done
if [ -z "$tool" ]; then
  echo "No docker or podman found. Install Docker Desktop (or OrbStack/Colima/podman) to run e2e on this host." >&2
  exit 1
fi

if ! "$tool" info >/dev/null 2>&1; then
  echo "$tool is installed but not running. Start Docker Desktop (or OrbStack/Colima), or run 'podman machine start', then try again." >&2
  exit 1
fi

version="$(sed -n "s/^  '@playwright\/test@\([0-9.]*\)':\$/\1/p" pnpm-lock.yaml | head -1)"
if [ -z "$version" ]; then
  echo "Could not read the @playwright/test version from pnpm-lock.yaml." >&2
  exit 1
fi
image="mcr.microsoft.com/playwright:v${version}-noble"

pnpm_version="$(sed -n 's/^  *"packageManager": *"pnpm@\([^"]*\)".*/\1/p' package.json | head -1)"
if [ -z "$pnpm_version" ]; then
  echo "Could not read the pnpm version from package.json packageManager." >&2
  exit 1
fi

echo "Running e2e in $image via $tool"

if ! "$tool" image inspect "$image" >/dev/null 2>&1; then
  if ! "$tool" pull "$image"; then
    echo "Could not pull $image." >&2
    exit 1
  fi
fi

tty_flag=""
if [ -t 0 ] && [ -t 1 ]; then
  tty_flag="-it"
elif [ -t 1 ]; then
  tty_flag="-t"
fi

# Linux node_modules live in a named volume so the host's macOS binaries
# (esbuild, rollup, libsql) are never replaced. dist/ and .astro/ get their
# own volumes too (and .cloudflare/.wrangler, so Linux workerd output stays off the host), so a Linux build never overwrites the host's.
# The Cloudflare runner's scratch copies in tmp/e2e-cf-env and tmp/e2e-cf-state do land on the host (throwaway). The name
# carries a hash of the repo path so two worktrees don't share them. e2e
# data goes to tmp/e2e-data only; data/ is hidden behind an empty tmpfs.
prefix="portfolio-e2e-$(printf '%s' "$PWD" | cksum | cut -d' ' -f1)"
mounts=(
  -v "$prefix-node-modules:/work/node_modules"
  -v "$prefix-dist:/work/dist"
  -v "$prefix-astro:/work/.astro"
  -v "$prefix-cache:/root/.cache"
  -v "$prefix-cloudflare:/work/.cloudflare"
  -v "$prefix-wrangler:/work/.wrangler"
)
if [ -d data ]; then
  mounts+=(--mount "type=tmpfs,dst=/work/data")
fi

# Expanded inside the container, not here.
# shellcheck disable=SC2016
inner='set -e
if ! command -v pnpm >/dev/null 2>&1; then
  npm install -g --silent --prefix /root/.cache/npm-global "pnpm@$pnpm_version"
fi
pnpm install --frozen-lockfile
if [ "${E2E_TARGET:-node}" = cloudflare ]; then
  exec pnpm e2e:cf "$@"
fi
exec pnpm e2e "$@"'

# shellcheck disable=SC2086
"$tool" run --rm --init --ipc=host $tty_flag \
  -v "$PWD":/work -w /work \
  "${mounts[@]}" \
  -e CI \
  -e E2E_TARGET \
  -e "pnpm_version=$pnpm_version" \
  -e pnpm_config_store_dir=/root/.cache/pnpm-store \
  -e PATH=/root/.cache/npm-global/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  "$image" bash -c "$inner" bash ${@+"$@"}
