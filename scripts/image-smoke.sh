#!/usr/bin/env bash
# Build the image, boot it on a random port with a throwaway /data volume, and
# check /healthz answers 200, /data is writable, migrate created /data/uploads and applied every migration, the container runs as uid
# 65532, pnpm did not try to install anything at start, / redirects to a
# locale, a locale page renders, an unknown locale is a 404 and `docker stop`
# ends the server with SIGTERM. Then clean up.
set -euo pipefail

cd "$(dirname "$0")/.."

image="${1:-portfolio:smoke}"
keep_image="${1:+yes}"
name="portfolio-smoke-$$"
data_volume="portfolio-smoke-data-$$"
backup_volume="portfolio-smoke-backups-$$"

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm -f "$data_volume" "$backup_volume" >/dev/null 2>&1 || true
  # Drop the default throwaway tag; keep an image the caller named.
  [ -n "$keep_image" ] || docker image rm -f "$image" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "image-smoke: $1" >&2
  docker logs "$name" >&2 || true
  exit 1
}

docker build -t "$image" .

docker run -d --name "$name" \
  -p 127.0.0.1::4321 \
  -v "$data_volume":/data \
  -v "$backup_volume":/backups \
  "$image" >/dev/null

port=""
status() {
  curl -s --max-time 5 -o /dev/null -w '%{http_code}' "${@:2}" "http://127.0.0.1:$port$1" || true
}

port="$(docker port "$name" 4321/tcp | head -1 | sed 's/.*://')" \
  || fail "container exited before its port could be read"
healthy=""
for _ in $(seq 1 30); do
  if [ "$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null || true)" != "true" ]; then
    fail "container exited before /healthz answered"
  fi
  if [ "$(status /healthz)" = "200" ]; then
    healthy=yes
    break
  fi
  sleep 2
done
[ -n "$healthy" ] || fail "/healthz did not return 200 within 60 s"

docker exec "$name" touch /data/.smoke || fail "/data is not writable"
docker exec "$name" test -d /data/uploads || fail "migrate did not create /data/uploads"
applied="$(docker exec "$name" node --input-type=module -e '
import { createClient } from "@libsql/client";
const c = createClient({ url: "file:/data/portfolio.db" });
console.log((await c.execute("select count(*) as n from __drizzle_migrations")).rows[0].n);
')" || fail "could not read __drizzle_migrations"
expected="$(grep -c '"tag"' drizzle/meta/_journal.json)"
[ "$applied" = "$expected" ] || fail "applied $applied migrations, expected $expected"

docker exec "$name" node scripts/backup.mjs >/dev/null || fail "backup failed inside the image"
[ "$(docker exec "$name" node scripts/backup.mjs list | wc -l | tr -d ' ')" = 1 ] \
  || fail "backup list did not show exactly one snapshot"

# The production pull ships in the image: its whole import graph loads with no credentials, does no
# I/O on import, needs no development dependency, and refuses to run unconfigured.
docker exec "$name" test -f scripts/pull-prod.mjs || fail "scripts/pull-prod.mjs is missing from the image"
[ "$(docker exec "$name" node --input-type=module -e '
await import("/app/scripts/pull-prod-api.mjs");
await import("/app/scripts/pull-prod.mjs");
const busy = process.getActiveResourcesInfo().filter((r) => !["TTYWrap", "PipeWrap"].includes(r));
console.log(busy.length === 0 ? "clean" : busy.join(","));
' 2>/dev/null)" = clean ] || fail "importing the pull scripts failed or did I/O"
docker exec "$name" test ! -e /app/e2e || fail "the image contains /app/e2e (test credentials)"
if docker exec "$name" node -e 'import("miniflare").then(() => process.exit(0), () => process.exit(1))' 2>/dev/null; then
  fail "the image contains development dependencies (miniflare resolves)"
fi
if pull_out="$(docker exec -e BACKUP_DIR=/backups -e CF_PULL_TOKEN= "$name" node scripts/pull-prod.mjs 2>&1)"; then
  fail "pull-prod succeeded without credentials"
fi
grep -q '^pull-prod: ' <<<"$pull_out" || fail "pull-prod did not fail with a redacted reason: $pull_out"

uid="$(docker exec "$name" id -u)"
[ "$uid" = 65532 ] || fail "container runs as uid $uid, expected 65532"

if grep -q 'install that runs before scripts failed' <<<"$(docker logs "$name" 2>&1)"; then
  fail "pnpm tried to install at start"
fi

location="$(curl -s --max-time 5 -o /dev/null -w '%{redirect_url}' \
  -H 'Accept-Language: fr-FR,fr;q=0.9' "http://127.0.0.1:$port/")"
[ "$location" = "http://127.0.0.1:$port/fr" ] || fail "/ redirected to '$location', expected /fr"
[ "$(status /en)" = 200 ] || fail "/en did not return 200"
[ "$(status /zz)" = 404 ] || fail "/zz did not return 404"
[ "$(status /admin/login)" = 200 ] || fail "/admin/login did not return 200"
admin_location="$(curl -s --max-time 5 -o /dev/null -w '%{redirect_url}' "http://127.0.0.1:$port/admin")"
[ "$admin_location" = "http://127.0.0.1:$port/admin/login?next=%2Fadmin" ] \
  || fail "/admin redirected to '$admin_location', expected the login page"

# `docker stop` sends SIGTERM; the server must end on it (143), not be
# SIGKILLed after the timeout or by a wrapper (137).
docker stop -t 10 "$name" >/dev/null
exit_code="$(docker inspect -f '{{.State.ExitCode}}' "$name")"
[ "$exit_code" = 143 ] || fail "docker stop ended the server with $exit_code, expected 143 (SIGTERM)"

# `image ls` reports the unpacked size; `image inspect` reports the compressed
# size under Docker Desktop's containerd image store.
size="$(docker image ls --format '{{.Size}}' "$image" | head -1)"

echo "image-smoke: OK ($image, $size, uid 65532, /healthz 200, /data writable, migrations $applied/$expected, / -> /fr, /en 200, /zz 404, stop 143, /admin/login 200, /admin -> login, backup ok, pull-prod importable)"
