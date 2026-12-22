# Operations

This runbook covers two targets. The sections up to the Cloudflare section are for the home box (one LAN container). The [Cloudflare (workers.dev)](#cloudflare-workersdev) section at the end covers the Worker.

The site is one container (`portfolio`) from `compose.yaml`. Data: `/data` (`portfolio.db` and `uploads/`), the volume `portfolio-data` or the folder `HOST_DATA_DIR`. Backups: `/backups`, the volume `portfolio-backups` or the folder `HOST_BACKUP_DIR`. The image runs as uid/gid 65532 unless `APP_UID`/`APP_GID` say otherwise.

Everything below runs in the repository folder on the box, e.g. `cd /srv/portfolio`.

## First install

1. Install Docker Engine with the Compose plugin; `git clone` the repository.
2. `cp .env.example .env` and set at least:
   - `SITE_URL` – the address you type in the browser, e.g. `http://192.168.1.20:4321` (used for canonical links, the sitemap and email links).
   - `PORT_BIND` – the box's LAN address and port, e.g. `192.168.1.20:4321`, so the port is not published on other interfaces. `4321` alone publishes on every interface.
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` and `ADMIN_TOTP_SECRET` (next step).
   - `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO` for contact email (see "Contact email"). Without `CONTACT_TO` messages are saved and show as failed in the inbox; with `CONTACT_TO` but without the Resend pair they are only logged (`mail to …`) and nothing is sent.
   - Optional: `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (both, or the contact form shows no check).
   - On Linux, `APP_UID` and `APP_GID` (`id -u`, `id -g`) only when `HOST_DATA_DIR` or `HOST_BACKUP_DIR` are folders you own.
   - `HOST_BACKUP_DIR` – a folder on a **second disk**, e.g. `/mnt/disk2/portfolio-backups`. Create it and give the container's user write access: `sudo mkdir -p /mnt/disk2/portfolio-backups && sudo chown 65532:65532 /mnt/disk2/portfolio-backups` (use your `APP_UID:APP_GID` instead of 65532 when you set them). Leaving it unset keeps backups in a volume on the same disk, which does not survive a disk failure.
3. Make the admin password hash and the authenticator secret. The running image has no TypeScript tooling, so use a one-off container built from the build stage:

   ```bash
   docker build --target build -t portfolio-tools .
   docker run --rm -it portfolio-tools pnpm admin:hash
   ```

   (or `pnpm install && pnpm admin:hash` with Node 24 on the box). It asks for the password twice without echo (at least 12 characters) and prints `pbkdf2_sha256:…`. Paste that into `.env` as `ADMIN_PASSWORD_HASH=…` unquoted; it contains no `$`, so Compose leaves it alone.

   Then make the authenticator secret (set `ADMIN_EMAIL` first; it labels the account):

   ```bash
   docker run --rm -it -e ADMIN_EMAIL=you@example.com portfolio-tools pnpm --silent admin:totp
   ```

   Scan the QR code with an authenticator app. Line 1 of the output is the secret: paste it into `.env` as `ADMIN_TOTP_SECRET=…`. Login asks for the email, the password and the 6-digit code.

4. `docker compose up -d --build`, then `docker compose ps` until `STATUS` shows `healthy` (about 30 s).
5. From a phone on the same Wi-Fi open `SITE_URL`: `/` goes to your language, `/admin` asks for the login (email, password and authenticator code).

## Deploy an update

```bash
git pull && docker compose up -d --build
docker compose ps                      # healthy
docker compose logs app | grep migrate # "… is up to date" (migrations run on every start)
```

The first update that includes the authenticator code refuses every login until `ADMIN_TOTP_SECRET` is set (see "First install" step 3), then `docker compose up -d`. The site itself keeps serving.

Data and backups are in volumes or host folders and survive the rebuild. Roll back by checking out the previous commit and running the same `up` command; a migration that already ran is not undone, so restore a backup taken before the deploy if the schema changed.

## Health and logs

```bash
docker compose ps                                   # healthy / unhealthy
curl -s -o /dev/null -w '%{http_code}\n' "$SITE_URL/healthz"   # 200 (503: database not ready)
docker compose logs -f --tail 100 app
docker compose restart app
```

## Backups

`scripts/backup.mjs` copies `portfolio.db` with SQLite's `VACUUM INTO` (consistent while the site is serving) and `uploads/` into `/backups/<UTC stamp>/` (for example `2026-12-14T031509Z`), checks the copy, then deletes older snapshots so that the newest snapshot of each of the 7 latest days remains (`BACKUP_KEEP` changes 7; a value that is not a whole number of at least 1 stops the backup before it writes anything).

Take one now:

```bash
docker compose exec -T app node scripts/backup.mjs
docker compose exec -T app node scripts/backup.mjs list
```

Nightly at 03:15 from the host's cron (`crontab -e`, as a user in the `docker` group):

```cron
15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/backup.mjs >> "$HOME/portfolio-backup.log" 2>&1
```

(`-T` is required: cron has no terminal.) Check it the morning after: `tail -3 ~/portfolio-backup.log` ends with `backup: <stamp> written; removed …` and `list` shows the new stamp. A failed run prints `backup: <reason>` and exits 1; older snapshots stay.

Offsite copy (optional, recommended): copy `HOST_BACKUP_DIR` to another machine, e.g. `rsync -a /mnt/disk2/portfolio-backups/ nas:/backups/portfolio/`. Encrypted offsite backups are planned for the public-launch phase.

## Restore

Restoring replaces the database and uploads with a snapshot. The current data is **moved aside**, to `/data/pre-restore-<stamp>/`, not deleted.

```bash
docker compose exec -T app node scripts/backup.mjs list     # pick a snapshot name
docker compose stop app
docker compose run --rm --no-deps app node scripts/backup.mjs restore 2026-12-14T031509Z
docker compose up -d
docker compose ps                                           # healthy
```

Then open the site and the admin and look at the content you expect. Migrations run on start, so a snapshot from an older version is brought up to date. When you are satisfied, remove the aside folder (`docker compose exec app rm -r /data/pre-restore-<stamp>`) or keep it.

Starting from nothing (new disk, lost volumes): install as above, `docker compose up -d --build`, then restore as above from your `HOST_BACKUP_DIR` or the offsite copy (put the `<stamp>` folder into `HOST_BACKUP_DIR` first).

### Restore drill

Prove the procedure on throwaway volumes (touches no real data; needs about 700 MB for the image):

```bash
bash scripts/restore-drill.sh
```

The last line is `restore-drill: OK (…)`. Run it after the first install, and again after changing the Dockerfile or `scripts/backup.mjs`. Then do one real restore of a real snapshot, from your backup folder, on the box before you rely on it: restore the newest snapshot as above, confirm the site, and (to undo) restore the `pre-restore` folder by moving its `portfolio.db` and `uploads` back.

The drill has two cycles: a local backup, then a pulled snapshot. For the second it generates a snapshot from a Miniflare D1 export of synthetic data. To rehearse a real pulled snapshot, run `bash scripts/restore-drill.sh <image> --snapshot <absolute-snapshot-directory>`: the directory must be named like `2026-12-14T031509Z` and hold `portfolio.db`. It is mounted read-only and copied into the drill's own volume, and only counts are logged. Both cycles must print `restore-drill: OK (…)`. The default run generates the snapshot on the host, so the machine needs Node 24 and the dev dependencies (`pnpm install`); on a Docker-only box pass `--snapshot`. Without either, the script exits 2 before any Docker work.

Record the drill: date, snapshot name, result, in the log below. For a pulled snapshot, write "pulled" in Notes.

| Date | Snapshot | Drill script | Real restore | Notes |
| ---- | -------- | ------------ | ------------ | ----- |
|      |          |              |              |       |

## Pulling production

`scripts/pull-prod.mjs` copies production into a snapshot on the home box. It exports the D1 database with Cloudflare's export API, imports it into a fresh `portfolio.db` and checks it (integrity, foreign keys, migration tracking present), then lists the R2 media bucket and copies each object into `uploads/`. It never migrates, restores, or writes to Cloudflare, and it needs no dependency beyond the image's production ones. It builds the snapshot in a hidden `.partial-<stamp>` folder and renames it into place, so `/backups` never holds a half-written snapshot under a real name.

### Status

Phase 4 adds the script, its settings and this section. No pull cron is installed and the home box is not cut over: the `backup.mjs` cron above remains the producer. The owner steps below are pending, and nothing here has been run against production.

- [ ] Token created with the permissions below; which R2 permission worked: ______ (bucket-scoped or account-wide fallback)
- [ ] Two live pulls completed; the second reused media from the first
- [ ] 03:15 export blocking accepted, in the cron's timezone
- [ ] Measured block window of each pull is under 10 seconds (if not, stop and ask the owner)
- [ ] A pulled snapshot passed the restore drill on the box (`--snapshot`), then one explicitly approved real restore

### Token and settings

One dedicated token for the pull. Never reuse the deploy token or a personal `cf auth login`. The owner creates, rotates and revokes it in the Cloudflare dashboard; the agent never sees it.

- **Account > D1 > Edit.** The export API requires it. It applies to every D1 database in the account, and it can write. The script only reads, but the token is not read-only; treat it like a write credential.
- **Account > Workers R2 Storage > Bucket Item Read**, limited to the `portfolio-media` bucket. If the live R2 calls reject the bucket-scoped permission, the accepted fallback is account-wide **Workers R2 Storage Read**. Record which one was used above.
- Nothing else: no Workers, DNS, token-management, or R2 write or administration permissions.

Settings go in `.env` (mode 0600) next to the others, and the owner recreates the service (`docker compose up -d`) to apply them:

```sh
CF_ACCOUNT_ID=<account id>
CF_D1_DATABASE_ID=<D1 UUID>
CF_R2_BUCKET=portfolio-media
CF_PULL_TOKEN=<token>
```

The three identifiers must match `cloudflare.config.ts`; the script stops on a mismatch. Compose passes all four to the container, so any process in it can read the token. Do not run `docker compose config` where the output is shared, and do not paste the token into a command line. For a run outside Docker: `BACKUP_DIR=<dir> node --env-file=<private-env-path> scripts/pull-prod.mjs` (Node does not read `.env` itself).

### Run and check

```bash
docker compose exec -T app node scripts/pull-prod.mjs
docker compose exec -T app node scripts/backup.mjs list
```

A successful run prints `pull-prod: <stamp> written; removed …`. A failure prints `pull-prod: <reason>` and exits 1; older snapshots stay. Messages name the stage (`d1 export`, `r2 list`, `r2 get`, `import`), never a token, signed URL or SQL. To check the log, look at the last lines of `~/portfolio-pull.log` for those two forms only.

First pull: confirm the snapshot is listed, then restore it with the drill (see "Restore drill"). Before cutover, run manual or trial pulls into a separate root so they never evict the home box's authoritative backups. `backup.mjs` pruning only counts snapshot-named folders, so a `pull-trial` folder inside `/backups` is never touched by the real backups. Inside `pull-trial` the same retention applies: a second pull on the same UTC day removes the first one there.

```bash
docker compose exec -T -e BACKUP_DIR=/backups/pull-trial app node scripts/pull-prod.mjs
docker compose exec -T -e BACKUP_DIR=/backups/pull-trial app node scripts/backup.mjs list
```

Run it twice (a second apart or more). Incremental check: before the second pull, note the inode of one media file (`docker compose exec -T app ls -i /backups/pull-trial/<stamp1>/uploads/<key>`); after it, the same key in the new snapshot has the same inode number, even though the first snapshot's name was removed, and `uploads/` has the same file count (or more). With an empty bucket there is nothing to compare. To restore from that root, stop the app and add `-e BACKUP_DIR=/backups/pull-trial` to `docker compose run --rm --no-deps app node scripts/backup.mjs restore <stamp>`. Delete the `pull-trial` folder when done. The export blocks D1 queries while it runs, so time each pull and write the block window down. Both must be under 10 seconds.

Requests time out after 30 s each (the SQL dump download gets its own 10 minutes), and an export that has not finished after 30 minutes fails. The whole pull is bounded at 45 minutes (`deadline exceeded`: nothing published, partial removed), below the one-hour stale-partial threshold.

### Snapshots

- **Layout.** Same as `backup.mjs`: `portfolio.db`, `uploads/`, `manifest.json`. The manifest gains `source` (account, database, bucket) and `media` (key, ETag, size). Older readers ignore the extra fields, and `list` and `restore` work on both kinds; `list` appends ` (pulled)` to snapshots whose manifest has a `source`. Media is reused only from a snapshot whose `source` matches.
- **Retention.** Shared with `backup.mjs`: the newest snapshot of each of the `BACKUP_KEEP` latest days. A second snapshot on the same day removes the older one of that day. A pull before cutover into the shared folder can therefore evict an authoritative home-box backup: use the separate `BACKUP_DIR=/backups/pull-trial` root from "Run and check" instead.
- **Disk and hardlinks.** Unchanged media is hardlinked from the previous snapshot, so one file can sit in several snapshots; the copy falls back to a plain copy where links are not allowed. These snapshots are immutable: `chown` or `chmod` on one file changes every snapshot that shares it. Never edit, chmod or chown a published snapshot in place. Rotation only removes names, and `restore` copies files, so restored data is independent.
- **Permissions.** `HOST_BACKUP_DIR` must be writable by uid/gid 65532 (or `APP_UID`/`APP_GID`), as for backups.
- **Consistency.** The D1 export and the later R2 listing are not one transaction. Media is add-only and content-addressed, so every key the database references already exists. An object deleted between the export and the listing is silently absent from the snapshot; its database row then points at a missing file, as in any restore of a deleted object. Only a deletion or replacement between the listing and the download fails the run, rather than keeping wrong data. The app never deletes media today.

### Failures and cleanup

- **Stale `.partial-<stamp>` folder.** A failed run removes its own. Anything older than an hour is removed by the next successful run.
- **`another pull holds .pull-prod.lock`.** The lock is the folder `/backups/.pull-prod.lock`. Confirm no `backup.mjs`, pull, restore or retention run is active (check the cron log and `docker compose logs`), then remove it yourself: `rm -r <backup folder>/.pull-prod.lock`. The folder holds `owner.json` (`pid`, `startedAt`, `host` of the run that created it); the error message shows the pid and start time when it can read them, so you can check that process is gone. A run removes only the lock it created. Never remove it while a producer runs.
- **`snapshot … already exists`.** Two runs in the same second. Run again in a later second.
- **`published <stamp>, but pruning old snapshots failed`.** The new snapshot is complete. Fix the cause (usually permissions) and let the next run prune.
- Never overlap manual backup, pull, restore or retention. Freeze admin edits while comparing a pull with the source for phase 5.

### Cron: three states

1. **Now, and during a home-box fallback:** keep the `backup.mjs` cron from "Backups". The pull is not scheduled.
2. **Phase 4 (disabled example, not installed):**

   ```cron
   # Enable only at phase-5 cutover, replacing the backup.mjs line, never alongside it.
   # 15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/pull-prod.mjs >> "$HOME/portfolio-pull.log" 2>&1
   ```

3. **After the phase-5 cutover:** the owner replaces the `backup.mjs` line with the pull line. To switch back, stop any active producer, then change cron.

Use exactly one producer. Entering credentials does not schedule anything. The restore and pre-restore recovery steps in "Restore" are unchanged; a pulled snapshot restores with them. Test a pull-related change on the box before merge, as in "Testing a change before merge".

## Rotate the admin password

1. `docker run --rm -it portfolio-tools pnpm admin:hash` (rebuild the tools image after pulling: `docker build --target build -t portfolio-tools .`).
2. Replace `ADMIN_PASSWORD_HASH` in `.env`, then `docker compose up -d` (recreates the container with the new value).
3. Existing sessions stay valid until they expire (14 days) or you sign out. To end every session now:
   `docker compose exec app node --input-type=module -e 'import {createClient} from "@libsql/client"; const c=createClient({url:"file:/data/portfolio.db"}); await c.execute("delete from admin_sessions")'`.

## Replace the authenticator (lost phone)

1. `docker run --rm -it -e ADMIN_EMAIL=you@example.com portfolio-tools pnpm --silent admin:totp` (rebuild the tools image after pulling: `docker build --target build -t portfolio-tools .`).
2. Replace `ADMIN_TOTP_SECRET` in `.env` with line 1 of the output, then `docker compose up -d`.
3. Scan the new QR code. Codes from the old app stop working.
4. To end existing sessions as well, use the `delete from admin_sessions` command in "Rotate the admin password".

## Contact email (Resend) check

1. In `.env`: `RESEND_API_KEY`, `MAIL_FROM` (a sender on a domain verified in Resend, e.g. `Portfolio <portfolio@your-domain>`), `CONTACT_TO` (your inbox). `docker compose up -d`.
2. Send a message from `$SITE_URL/en/contact` with your own address as the sender.
3. It arrives at `CONTACT_TO`, and the message in `/admin/messages` shows `delivered`. If it shows `failed`, the error line there names the cause (`CONTACT_TO is not set`, a Resend HTTP error such as 403 for an unverified domain, a timeout). Fix `.env`, `docker compose up -d`, and use **Retry** on the message.
4. `docker compose logs app | grep 'mail to'` shows lines only when Resend is **not** configured (the console mailer): that means nothing was sent.

## Troubleshooting

- **Login always fails with the right password.** `docker compose logs app | grep ADMIN_TOTP_SECRET`: a line there means the secret is unset or malformed (see "Replace the authenticator"). Otherwise check the box's clock (NTP, `timedatectl`): codes are valid for about ±30 s. A code that already signed you in is refused, so if you just signed in elsewhere (another tab or device), wait for the next one.
- **A form returns 403** (contact, login, admin save). Astro rejects the POST because the browser did not send `Sec-Fetch-Site: same-origin` (or `Origin` does not match). Every current browser sends it, so the usual causes are `curl` or a script (add `-H 'Sec-Fetch-Site: same-origin'`) and a proxy that strips the header. The app does not use `Host`/`X-Forwarded-*`, so a LAN IP, a hostname or a reverse proxy all work for browsers. Do not add a custom origin check.
- **`healthy` never appears / `/healthz` is 503.** `docker compose logs app`. `EACCES` or `SQLITE_CANTOPEN` on `/data`: the data folder is not writable by the container's user. Named volume: it was created by an older image or by hand as root; fix once with `docker run --rm -v portfolio-data:/data alpine chown -R 65532:65532 /data`. Bind folder: `sudo chown -R "$APP_UID:$APP_GID" "$HOST_DATA_DIR"` with the same ids as in `.env` (`APP_UID`/`APP_GID` default to 65532).
- **Backup fails with `EACCES` or `ENOENT` on `/backups`.** Same cause for the backups mount. A new `portfolio-backups` volume is created owned by 65532 even when `.env` sets `APP_UID`/`APP_GID`, so with other ids fix it once: `docker run --rm -v portfolio-backups:/backups alpine chown "${APP_UID:-65532}:${APP_GID:-65532}" /backups` (with `APP_UID`/`APP_GID` exported in the shell, or type the numbers). For a `HOST_BACKUP_DIR` folder: `sudo chown "$APP_UID:$APP_GID" "$HOST_BACKUP_DIR"`.
- **`restore` says `the app answers on port 4321: stop the app first`.** Run `docker compose stop app` before `docker compose run --rm --no-deps app node scripts/backup.mjs restore <name>`, and never restore through `docker compose exec`: the running app would keep writing to the moved files.
- **`backup: snapshot … already exists`.** Two backups in the same second; run once more. A backup that is cut off leaves a `.partial-<stamp>` folder; the next backup removes it once it is more than an hour old.
- **Backup log says `database is locked`.** The script waits 10 s; a longer lock means something else holds the database (a second container or a host `pnpm start` on the same folder). One process per `portfolio.db`.
- **Port not reachable from the phone.** `PORT_BIND` is the wrong address, or the box's firewall (`ufw allow from 192.168.1.0/24 to any port 4321 proto tcp`).
- **Pages show the wrong host in links or the sitemap.** `SITE_URL` in `.env`; `docker compose up -d` after changing it.
- **Disk filling up.** `docker system df`; `docker image prune -f` after deploys.

## Release checklist (LAN release, spec §14)

Tick each item on the box, from a phone and a desktop on the LAN.

- [ ] Public flows: `/` redirects by language; Work, Journal, About, Résumé, Contact open in en, fr and vi; search and tags work; language switcher and theme toggle persist.
- [ ] Admin flows: sign in/out; create, edit, translate, schedule, publish and unpublish a post and a project; upload an image and the résumé PDF; preview; the inbox.
- [ ] English content loaded: profile (name, headline, intro, bio, links, portrait), at least two experience entries, skills groups, résumé PDF, at least one published project and one published post.
- [ ] Public UI is complete in en/fr/vi (`pnpm check` passes the dictionary tests); fr/vi authored content may follow.
- [ ] `Quality` workflow green on `master` (check, e2e, audit, image smoke), checked on GitHub after the merge.
- [ ] Contact email delivered to `CONTACT_TO` from the box (see "Contact email check").
- [ ] A backup exists in the second-disk folder, the nightly cron has run once, `scripts/restore-drill.sh` passed, and one real restore was done and logged in the drill table.
- [ ] `docs/polish-audit.md` has no open item marked "blocking".

## Cloudflare (workers.dev)

The Worker serves `https://portfolio.hanthony.workers.dev`. Only the workers.dev address is attached; the custom domain comes in a later phase. The home box above is unchanged and remains the authoritative copy of the content. Until off-platform backups exist, the D1 database holds only disposable content and is not a copy of the home box.

### Owner setup

- Plan: Workers Paid. The owner chose it on 2026-12-20 because the Free plan's 10 ms CPU limit failed on a login request (17 ms). Hashing is unchanged: PBKDF2-SHA256 at 100,000 iterations.
- Log in with your own account in a private terminal: `pnpm exec cf auth login`. Do not put a token in the repository, `.env` or the shell history.
- Resources: D1 database `portfolio` and R2 bucket `portfolio-media`. The account id and the D1 UUID are public identifiers, held in `cloudflare.config.ts`. Neither is a secret.
- Time Travel retention: Cloudflare's documentation lists 30 days on Paid (7 days on Free). Confirm the value for this database in the dashboard before you rely on a bookmark.

### Worker secrets

Eight secrets live in Cloudflare, not in `.env`: `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. `SITE_URL` is a plain binding, not a secret.

First deploy (bootstrap). The CLI cannot set secrets on a Worker that does not exist yet, so the first deploy carries them in a JSON file:

1. Create a private directory outside the repository and not under `/tmp`: `mkdir -m 700 <private-dir>`, then `umask 077`. Write a JSON object that maps each of the eight names to its string value. Use JSON, not dotenv, which expands `$VAR` inside values. Do this with tracing and screen recording off.
2. From the checkout at the authorized commit, run the build and checks, then deploy with the file:

   ```bash
   export DEPLOY_TARGET=cloudflare
   pnpm build:cf:prod
   node scripts/check-bundle.mjs cloudflare
   node scripts/cf-preflight.mjs
   pnpm exec cf deploy --prebuilt --no-provision --message "$(git rev-parse HEAD)" --secrets-file <path-to-json-file>
   ```

   Run each step only if the previous one succeeded. Do not export any of the eight names in this shell.

3. Delete the file immediately, whatever the outcome: `rm <path-to-json-file>`, then confirm it is gone. Remove the private directory if you created it only for this step. Do not rely on secure-erase flags.
4. Check the names with `pnpm exec cf workers secrets list --worker portfolio`. The output shows names and versions only.

Rotations. Once the Worker exists, rotate one name at a time at the masked prompt:

```bash
pnpm exec cf workers secrets update <NAME> --worker portfolio --type secret_text
```

Run it once per name. Never run it before the Worker exists. Never pass a value in argv (`--text`) or in a file.

### Configuration

- `pnpm build:cf:prod` sets `SITE_URL=https://portfolio.hanthony.workers.dev` and runs `pnpm build:cf`. Every production build uses it. A plain `pnpm build:cf` bakes in the local origin, `http://127.0.0.1:4322`, and the preflight refuses that origin for a deploy.
- `scripts/cf-preflight.mjs` runs before any remote command. It checks that the built `worker.config.json` carries the production origin. It also checks that `CLOUDFLARE_ACCOUNT_ID`, when it is set (even as an empty string), matches the account id in `cloudflare.config.ts`. An absent variable passes; an empty one fails.
- `cloudflare.config.ts` holds the account id and the D1 UUID. `scripts/remote-config.mjs` reads them with strict patterns and never executes that file. Comments are ignored, and an unrecognized or duplicated identifier stops the command.

### Testing a change before merge

Test a pull request on the home box with the Node steps above before you merge it. The Worker changes only when a commit reaches `master`. No Worker deploy comes from a branch.

### Activation

The deploy workflow, `.github/workflows/deploy.yml`, is committed disabled. It runs only when:

- the repository variable `CF_DEPLOY_ENABLED` is exactly `true`. Unset or `false` skips the job;
- the GitHub environment `production` holds `CLOUDFLARE_API_TOKEN` (account-scoped: Workers Scripts edit and D1 edit) and `CLOUDFLARE_ACCOUNT_ID`, and its deployment branches are limited to `master`.

Before you set `CF_DEPLOY_ENABLED=true`, all of these must have passed: the Workers Paid upgrade, a full CPU sample on Paid with no `exceededCpu` outcome (login, 5 MB image, 10 MB PDF, `/en/blog`), the production client-address check (aggregated `login_attempts` counts from two connections), the remote migration check and the manual first deploy. On the first enabled run, check in its log that the deployment ref is `master`; if it is not, set the variable back to `false` and stop.

Only the `Record bookmark`, `Apply migrations` and `Deploy` steps receive those two credentials. They are never in the app's environment schema (`astro.config.mjs`), `.env.example` or `compose.yaml`. No application secret value appears in the workflow.

### Quality, then Deploy

Deploy follows a successful Quality run on a push to `master`. It checks out the exact commit that Quality tested, then runs `pnpm build:cf:prod`, the bundle check, the preflight, the bookmark, `pnpm db:migrate:cf --remote` and `cf deploy --prebuilt --no-provision`, with the commit SHA as the message. Pull requests, failed or cancelled Quality runs and other branches do not deploy.

Deploy runs are serialized in the group `deploy-production`, and running deploys are never cancelled. GitHub concurrency is not a first-in-first-out queue: a pending run can be replaced, and runs can arrive out of order. Each run deploys its own SHA, never the current `master`. If a Deploy log shows a stale deployment, report it before you change anything.

Do not re-run a Quality run for an older `master` commit once a newer one has deployed: its success triggers Deploy, which puts that older SHA back in production.

### Where the bookmark appears

Every deploy prints a line like this before its first migration:

```text
d1-bookmark: database <id> at <ISO time> sha <sha> bookmark <bookmark>
```

In CI it appears in the Deploy log, step `Record bookmark`. From a laptop it appears in the `pnpm deploy:cf` output. Save it. It is the only recovery point for that deploy's migration.

### Normal merge deploys

When the Quality run for a merge to `master` passes, Deploy runs with no action from you. Migrations run first, then the prebuilt Worker is uploaded. Check the Deploy log for the SHA, the bookmark line and the migration result.

### Laptop deploy (`pnpm deploy:cf`)

Use this only as a break-glass path. It runs, in order: `scripts/deploy-guard.mjs`, `pnpm install --frozen-lockfile` (so the bundle uses the locked dependencies), `pnpm build:cf:prod`, the bundle check, the preflight, the bookmark, `pnpm db:migrate:cf --remote` and `cf deploy --prebuilt --no-provision`. It takes no arguments and has no override.

The guard works like this:

- If `CI` is set to a nonempty value, the guard returns early. CI deploys the exact SHA that Quality tested. An empty `CI` value does not skip the checks.
- Otherwise the working tree must be clean, including untracked files. `git fetch origin master` must succeed, `FETCH_HEAD` must equal `origin/master`, `HEAD` must equal `origin/master`, and the tree must still be clean. Any failure stops the deploy.

Run it only from a clean, equal `master`. Laptop and CI deploys do not lock each other, because GitHub's concurrency does not cover a laptop. Check the Actions tab for an active Deploy run before you start.

### What a failed stage leaves

- Guard, build, bundle check or preflight fails: nothing remote has changed.
- Bookmark fails: nothing has changed. The migration and the deploy did not start.
- Migration fails: the D1 batch is atomic. The failed batch leaves no partial schema or rows, the old code keeps serving, and the schema is unchanged.
- Deploy fails: the migration is already applied. The old code keeps serving on the expanded schema.

Never retry an uncertain migration or deploy automatically. First inspect:

- the migration tracking table: `pnpm exec cf d1 query <UUID> --sql 'select hash, created_at from __drizzle_migrations order by created_at'`;
- the bookmark printed for that run;
- the active SHA, on the Workers dashboard deployments page. The installed `cf` (1.2.0) has no deployments command, so the dashboard is the source here.

Gradual split: if a gradual deployment split is active, `cf deploy` asks whether to replace it with 100%. In non-interactive CI without `--force`, the deploy cancels and leaves the split unchanged. Do not pass `--force`. Check the active deployment on the dashboard first, then decide.

### Rollback

Code rollback: revert the pull request and merge it through a green Quality run, which then deploys the revert. Do not force-push and do not deploy from a laptop. A revert does not undo D1. Migrations use expand and contract: old code runs against the expanded schema, so a revert must tolerate that schema.

Data rollback is owner-only, and it discards writes:

1. Set `CF_DEPLOY_ENABLED` to unset or `false`.
2. Wait for any running Deploy to finish.
3. Freeze admin edits.
4. Note the database UUID, the bookmark and the SHA.
5. Accept that writes made after the bookmark are lost.
6. Run `pnpm exec cf d1 time-travel restore <UUID> --bookmark <BOOKMARK>` and type the confirmation at the prompt.
7. Save the previous bookmark that the restore response prints. It is the undo point for the restore.
8. Verify the tracking table, `/healthz`, login, media and content, using code compatible with the restored schema.
9. Re-enable automation only after step 8. Do not redeploy at once in a way that reapplies an unwanted migration.

While a restore is running, nobody runs `pnpm deploy:cf` from a laptop.

`--force` skips the confirmation prompt. Use it only with explicit approval, and record that approval in the runbook entry. Never add it automatically.

Limits: a restore does not restore R2 uploads. Time Travel is not a replacement for off-platform backups. Rehearse restores on disposable benchmark data only.
