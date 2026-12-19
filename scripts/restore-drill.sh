#!/usr/bin/env bash
# Restore drill on throwaway volumes: boot the image, add a record and an upload,
# take a backup, change both, stop the app, restore the backup with a one-off
# container, start the app again and check the data is back as it was at the
# backup and the later changes are kept aside. Real volumes are never touched.
set -euo pipefail

cd "$(dirname "$0")/.."

image="${1:-portfolio:drill}"
keep_image="${1:+yes}"
name="portfolio-drill-$$"
data_volume="portfolio-drill-data-$$"
backup_volume="portfolio-drill-backups-$$"

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm -f "$data_volume" "$backup_volume" >/dev/null 2>&1 || true
  [ -n "$keep_image" ] || docker image rm -f "$image" >/dev/null 2>&1 || true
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

docker build -t "$image" .
docker run -d --name "$name" -v "$data_volume":/data -v "$backup_volume":/backups "$image" >/dev/null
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

# 3. Stop the app, restore with a one-off container on the same volumes, start again.
docker stop "$name" >/dev/null
docker run --rm -v "$data_volume":/data -v "$backup_volume":/backups "$image" \
  node scripts/backup.mjs restore "$snapshot" || fail "restore failed"
docker start "$name" >/dev/null
wait_healthy

# 4. The backup's state is back; the later change is kept aside, not lost.
[ "$(tags count)" = 1 ] || fail "restored database does not have exactly one tag"
docker exec "$name" test -f /data/uploads/drill-before.txt || fail "restored upload is missing"
docker exec "$name" test ! -e /data/uploads/drill-after.txt || fail "the later upload survived the restore"
aside="$(docker exec "$name" sh -c 'ls -d /data/pre-restore-* | head -1')"
docker exec "$name" test -f "$aside/uploads/drill-after.txt" || fail "the later upload was not kept aside"

echo "restore-drill: OK ($image, snapshot $snapshot restored, 2 tags -> 1, later data kept in ${aside##*/})"
