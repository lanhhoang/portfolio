#!/usr/bin/env bash
# Restore drill on throwaway volumes: boot the image, add a record and an upload,
# take a backup, change both, stop the app, restore the backup with the
# documented `docker compose run --rm --no-deps app` line, start the app again
# and check the data is back as it was at the backup and the later changes are
# kept aside. It runs as its own compose project with an empty env file, no
# published port and its own volumes, so real volumes and .env are never touched.
#
# Usage: restore-drill.sh [image] [--snapshot <absolute-snapshot-directory>]
# A second cycle restores a pulled snapshot (scripts/pull-prod.mjs layout): the given
# directory, or one generated from a genuine Miniflare D1 export under /tmp. The source is
# only ever mounted read-only; it is copied into the drill's own backup volume.
set -euo pipefail

cd "$(dirname "$0")/.."

usage() {
  echo "usage: restore-drill.sh [image] [--snapshot <absolute-snapshot-directory>]" >&2
  exit 2
}

# Parsed before anything is assigned or any Docker work starts.
image_arg=""
snapshot_src=""
case $# in
  0) ;;
  1)
    case "$1" in -*) usage ;; esac
    image_arg="$1"
    ;;
  3)
    case "$1" in -*) usage ;; esac
    [ "$2" = "--snapshot" ] || usage
    [ -n "$3" ] || usage
    image_arg="$1"
    snapshot_src="$3"
    ;;
  2)
    # `--snapshot` alone (no image) or `image --snapshot` (no value)
    usage
    ;;
  *) usage ;;
esac
if [ -n "$snapshot_src" ]; then
  case "$snapshot_src" in /*) ;; *) echo "restore-drill: --snapshot needs an absolute directory" >&2; exit 2 ;; esac
  snapshot_src="${snapshot_src%/}"
  [[ "$(basename "$snapshot_src")" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z$ ]] \
    || { echo "restore-drill: the snapshot directory must be named like 2026-12-14T031509Z" >&2; exit 2; }
  [ -d "$snapshot_src" ] && [ ! -L "$snapshot_src" ] && [ -f "$snapshot_src/portfolio.db" ] \
    || { echo "restore-drill: --snapshot must be a snapshot directory holding portfolio.db" >&2; exit 2; }
fi

# The default pulled-snapshot cycle runs on the host: it needs Node and the dev dependencies.
if [ -z "$snapshot_src" ]; then
  if ! command -v node >/dev/null 2>&1 || ! node --input-type=module -e 'await import("miniflare")' >/dev/null 2>&1; then
    echo "restore-drill: generating a pulled snapshot needs Node 24 and dev dependencies (pnpm install); or pass --snapshot <abs-dir>" >&2
    exit 2
  fi
fi

image="${image_arg:-portfolio:drill}"
keep_image="${image_arg:+yes}"
name="portfolio-drill-$$"
data_volume="portfolio-drill-data-$$"
backup_volume="portfolio-drill-backups-$$"
work="$(mktemp -d)"
: >"$work/empty.env"
# Same service as compose.yaml; only the names, port and volumes differ.
cat >"$work/drill.yaml" <<YAML
services:
  app:
    image: $image
    container_name: $name
    user: "65532:65532"
    ports: !reset []
    volumes: !override
      - drill-data:/data
      - drill-backups:/backups
volumes:
  drill-data:
    name: $data_volume
  drill-backups:
    name: $backup_volume
YAML
compose() {
  docker compose -p "$name" --env-file "$work/empty.env" -f compose.yaml -f "$work/drill.yaml" "$@"
}

gen=""
cleanup() {
  # No `down -v`: the base file declares the real volumes; remove only the drill's.
  compose down --remove-orphans >/dev/null 2>&1 || true
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm -f "$data_volume" "$backup_volume" >/dev/null 2>&1 || true
  [ -n "$keep_image" ] || docker image rm -f "$image" >/dev/null 2>&1 || true
  rm -rf "$work"
  [ -z "$gen" ] || rm -rf "$gen"
}
trap cleanup EXIT

fail() {
  echo "restore-drill: $1" >&2
  docker logs "$name" >&2 || true
  exit 1
}

wait_healthy() {
  for _ in $(seq 1 30); do
    if docker exec "$name" node -e "fetch('http://127.0.0.1:4321/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))" 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  fail "/healthz did not return 200 within 60 s"
}

# tags add | tags count: the drill's marker rows (a tag needs only created_at).
tags() {
  docker exec "$name" node --input-type=module -e '
import { createClient } from "@libsql/client";
const c = createClient({ url: "file:/data/portfolio.db" });
if (process.argv[1] === "add") await c.execute("insert into tags(created_at) values (1)");
console.log(Number((await c.execute("select count(*) as n from tags")).rows[0].n));
' "$1"
}

# Prints a JSON summary of a data directory (per-table row counts, ordered migration
# tracking, media key/size/sha256). Read-only; the drill compares two of these.
state_js='
import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
const root = process.argv[1];
const c = createClient({ url: "file:" + root + "/portfolio.db" });
const names = (await c.execute("select name from sqlite_schema where type = \u0027table\u0027 and name not glob \u0027sqlite_*\u0027 and name not glob \u0027_cf_*\u0027 order by name")).rows.map((r) => r.name);
const counts = {};
for (const t of names) counts[t] = Number((await c.execute("select count(*) as n from \"" + t + "\"")).rows[0].n);
const tracking = (await c.execute("select hash, created_at from __drizzle_migrations order by created_at")).rows.map((r) => [r.hash, Number(r.created_at)]);
const media = readdirSync(root + "/uploads").sort().map((k) => { const b = readFileSync(root + "/uploads/" + k); return [k, b.length, createHash("sha256").update(b).digest("hex")]; });
console.log(JSON.stringify({ counts, tracking, media }));
c.close();
'

docker build -t "$image" .
compose up -d --no-build app >/dev/null 2>&1 || fail "compose up failed"
wait_healthy

# 1. State worth keeping, then a backup of it.
[ "$(tags add)" = 1 ] || fail "could not add the first tag"
docker exec "$name" sh -c 'echo before > /data/uploads/drill-before.txt'
docker exec "$name" node scripts/backup.mjs >/dev/null || fail "backup failed"
snapshot="$(docker exec "$name" node scripts/backup.mjs list | head -1 | cut -d' ' -f1)"
[ -n "$snapshot" ] || fail "backup list is empty"

# 2. A later change that the restore must undo.
[ "$(tags add)" = 2 ] || fail "could not add the second tag"
docker exec "$name" sh -c 'echo after > /data/uploads/drill-after.txt'

# 3. Restore refuses while the app runs; stop it, restore with the documented
#    one-off line, start again.
refusal="$(compose run --rm --no-deps app node scripts/backup.mjs restore "$snapshot" 2>&1)" \
  && fail "restore ran while the app was up"
grep -q 'stop the app first' <<<"$refusal" || fail "restore failed for another reason: $refusal"
compose stop app >/dev/null 2>&1
compose run --rm --no-deps app node scripts/backup.mjs restore "$snapshot" >/dev/null \
  || fail "restore failed"
compose up -d --no-build app >/dev/null 2>&1 || fail "compose up after restore failed"
wait_healthy

# 4. The backup's state is back; the later change is kept aside, not lost.
[ "$(tags count)" = 1 ] || fail "restored database does not have exactly one tag"
docker exec "$name" test -f /data/uploads/drill-before.txt || fail "restored upload is missing"
docker exec "$name" test ! -e /data/uploads/drill-after.txt || fail "the later upload survived the restore"
aside="$(docker exec "$name" sh -c 'ls -d /data/pre-restore-* | head -1')"
docker exec "$name" test -f "$aside/uploads/drill-after.txt" || fail "the later upload was not kept aside"

echo "restore-drill: OK ($image, snapshot $snapshot restored, 2 tags -> 1, later data kept in ${aside##*/}, refused while running)"

# 5. Pulled snapshot cycle. Without --snapshot, generate one on the host from the genuine
#    Miniflare D1 export (dev dependencies, never production-image tools).
if [ -z "$snapshot_src" ]; then
  gen="$(mktemp -d /tmp/portfolio-drill-pulled.XXXXXX)"
  chmod 755 "$gen"
  snapshot_src="$(node test/helpers/pulled-snapshot.mjs "$gen/out")" || fail "could not generate a pulled snapshot"
  chmod -R a+rX "$gen"
  source_kind="generated from a Miniflare export"
else
  source_kind="supplied"
fi
pname="$(basename "$snapshot_src")"
[[ "$pname" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z$ ]] || fail "generated snapshot has an unexpected name"

# Copy into the isolated backup volume: no network, source read-only, root only for cp/chown.
# `mkdir` without -p fails on an existing target instead of merging into it.
docker run --rm --network none --user 0:0 --entrypoint sh \
  --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
  --mount type=bind,src="$snapshot_src",dst=/pull-source,readonly -v "$backup_volume:/backups" "$image" \
  -c 'set -eu; mkdir "/backups/$1"; cp -a /pull-source/. "/backups/$1/"; chown -R 65532:65532 "/backups/$1"; chmod -R u+rwX "/backups/$1"' \
  sh "$pname" >/dev/null 2>&1 || fail "could not copy the pulled snapshot into the drill backup volume"

# Expected state, taken from the read-only source before anything is mutated; kept in the
# private work dir, never printed.
docker run --rm --network none --entrypoint node --mount type=bind,src="$snapshot_src",dst=/pull-source,readonly "$image" \
  --input-type=module -e "$state_js" /pull-source >"$work/expected.json" 2>/dev/null \
  || fail "could not read the pulled snapshot"

# Mutate the drill's data, then restore the pulled snapshot over it.
tags add >/dev/null
docker exec "$name" sh -c 'echo later > /data/uploads/drill-pulled-after.txt'
compose stop app >/dev/null 2>&1
compose run --rm --no-deps app node scripts/backup.mjs restore "$pname" >/dev/null \
  || fail "restoring the pulled snapshot failed"
compose up -d --no-build app >/dev/null 2>&1 || fail "compose up after the pulled restore failed"
wait_healthy

# The container ran migrate.mjs on start: state and tracking must equal the source's.
docker exec "$name" node --input-type=module -e "$state_js" /data >"$work/actual.json" 2>/dev/null \
  || fail "could not read the restored data"
cmp -s "$work/expected.json" "$work/actual.json" \
  || fail "restored state (row counts, migration tracking or media) differs from the pulled snapshot"
docker exec "$name" test ! -e /data/uploads/drill-pulled-after.txt || fail "the later upload survived the pulled restore"
aside2="$(docker exec "$name" sh -c 'for d in /data/pre-restore-*; do [ -f "$d/uploads/drill-pulled-after.txt" ] && echo "$d"; done | head -1')"
[ -n "$aside2" ] || fail "the later upload was not kept aside by the pulled restore"
docker exec "$name" test -f "$aside2/portfolio.db" || fail "the later database was not kept aside by the pulled restore"

counts="$(node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(Object.keys(s.counts).length+" tables, "+s.tracking.length+" migrations, "+s.media.length+" media files")' "$work/expected.json")"
echo "restore-drill: OK (pulled snapshot $pname ($source_kind) restored: $counts match, tracking unchanged after start, later data kept in ${aside2##*/})"
