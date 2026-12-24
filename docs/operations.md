# Operations

This runbook covers two targets. The sections up to the Cloudflare section are for the home box (one LAN container). The [Cloudflare (workers.dev)](#cloudflare-workersdev) section covers the Worker, and [Cutover, failover and fail-back](#cutover-failover-and-fail-back) covers moving production between the two.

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

   (or `pnpm install && pnpm admin:hash` with Node 26 on the box). It asks for the password twice without echo (at least 12 characters) and prints `pbkdf2_sha256:…`. Paste that into `.env` as `ADMIN_PASSWORD_HASH=…` unquoted; it contains no `$`, so Compose leaves it alone.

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
docker compose run --rm --no-deps app node scripts/backup.mjs restore 2026-12-14T031509Z && docker compose up -d
docker compose ps                                           # healthy
```

Start the app only after the line `backup: restored <stamp>; …`. The script moves the current data aside before it copies, so a restore that fails (full disk, unreadable file) can leave a new database with missing media. In that case leave the app stopped, fix the cause and run the restore again.

Then open the site and the admin and look at the content you expect. Migrations run on start, so a snapshot from an older version is brought up to date. When you are satisfied, remove the aside folder (`docker compose exec app rm -r /data/pre-restore-<stamp>`) or keep it.

Starting from nothing (new disk, lost volumes): install as above, `docker compose up -d --build`, then restore as above from your `HOST_BACKUP_DIR` or the offsite copy (put the `<stamp>` folder into `HOST_BACKUP_DIR` first).

### Restore drill

Prove the procedure on throwaway volumes (touches no real data; needs about 700 MB for the image):

```bash
bash scripts/restore-drill.sh
```

The last line is `restore-drill: OK (…)`. Run it after the first install, and again after changing the Dockerfile or `scripts/backup.mjs`. Then do one real restore of a real snapshot, from your backup folder, on the box before you rely on it: restore the newest snapshot as above, confirm the site, and (to undo) restore the `pre-restore` folder by moving its `portfolio.db` and `uploads` back.

The drill has two cycles: a local backup, then a pulled snapshot. For the second it generates a snapshot from a Miniflare D1 export of synthetic data. To rehearse a real pulled snapshot, run `bash scripts/restore-drill.sh <image> --snapshot <absolute-snapshot-directory>`: the directory must be named like `2026-12-14T031509Z` and hold `portfolio.db`. It is mounted read-only and copied into the drill's own volume, and only counts are logged. Both cycles must print `restore-drill: OK (…)`. The default run generates the snapshot on the host, so the machine needs Node 26 and the dev dependencies (`pnpm install`); on a Docker-only box pass `--snapshot`. Without either, the script exits 2 before any Docker work.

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

3. **After the cutover** (see [Cutover](#cutover)): the owner replaces the `backup.mjs` line with the pull line. To switch back, stop any active producer, then change cron.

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
- **A form returns 403** (contact, login, admin save). Astro rejects the POST because the browser did not send `Sec-Fetch-Site: same-origin` (or `Origin` does not match). Browsers send that header only over HTTPS and on `localhost` or `127.0.0.1`. On a plain-HTTP address such as `http://192.168.1.20:4321` they leave it out, and the app does not trust `Host`, so **every form there is refused**: contact, login, admin saves, and remembering a clicked language (the link itself still works). Reach the app over HTTPS, or through an SSH tunnel to `localhost`. Other causes are `curl` or a script (add `-H 'Sec-Fetch-Site: same-origin'`) and a proxy that strips the header. Do not add a custom origin check.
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

## Launch with the opening soon page

The site can go live on its domain before the content exists. While the switch in `/admin/site` is on, visitors see only the opening page (`/en`, `/fr`, `/vi`; only the public languages) and the contact form; every other page sends them to the opening page. You see the real site while signed in, and every admin page shows "Opening soon page is on". The switch is off by default and works on the next request, without a deploy.

Before you make the address public:

- [ ] The public languages are the ones you want: `/admin/languages`. A language that is off has no opening page; its address goes to a public one.
- [ ] Profile text (name and headline) saved in each public language. A language without it shows "Portfolio" and no headline, and search engines are told not to list it.
- [ ] The public email and the links in the profile are real: the footer of the contact page shows them.
- [ ] `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` set, so the form has a spam check.
- [ ] `CONTACT_TO` empty until Resend works (see [Contact email (Resend) check](#contact-email-resend-check)). While it is empty, each message is saved, shows as **Delivery failed** and can be sent again later. With `CONTACT_TO` set but Resend not configured, messages are marked "delivered" though nothing was sent, and cannot be sent again.
- [ ] The switch is on: `/admin/site`, tick "Opening soon page", Save.
- [ ] Checked in a private window: `/en`, and `/fr` and `/vi` when they are public, show the opening page, `/en/projects` lands on `/en`, and a test message appears in `/admin/messages`.

Nobody is alerted about a message while email is off, so look at the dashboard often.

To open the site: untick the box in `/admin/site` and save. Everything returns at once; content, publishing states and schedules were never changed. Check `/en/projects` in a private window. Search engines may take a while to notice.

If the setting cannot be read, visitors get "This site is temporarily unavailable" (503) instead of the real site, and the log says `Opening soon setting could not be read`. Every admin page shows a warning too. The usual cause is a missing migration. `/healthz` can still answer 200, because it does not check this setting.

If only the public languages cannot be read, the site stays up with all three languages, so one you turned off is visible again. The log says `Public languages could not be read`, and `/admin/languages` shows an error page. The usual cause is a missing migration here too; your saved choice is kept.

## Cloudflare (workers.dev)

The Worker serves `https://portfolio.hanthony.workers.dev`. Only the workers.dev address is attached; the custom domain is attached at the cutover (see [Cutover, failover and fail-back](#cutover-failover-and-fail-back)). The home box above is unchanged and remains the authoritative copy of the content. Until off-platform backups exist, the D1 database holds only disposable content and is not a copy of the home box.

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
- `scripts/cf-preflight.mjs` runs before any remote command. It checks that the built `worker.config.json` carries the production origin, and that `cloudflare.config.ts` agrees with it: a workers.dev origin declares no `domains`, and a custom hostname is the only domain, with `workersDev` and `previewUrls` set to `false`. It also checks that `CLOUDFLARE_ACCOUNT_ID`, when it is set (even as an empty string), matches the account id in `cloudflare.config.ts`. An absent variable passes; an empty one fails.
- `cloudflare.config.ts` holds the account id and the D1 UUID. `scripts/remote-config.mjs` reads them with strict patterns and never executes that file. Comments are ignored, and an unrecognized or duplicated identifier stops the command.

### Testing a change before merge

Test a pull request on the home box with the Node steps above before you merge it. The Worker changes only when a commit reaches `master`. No Worker deploy comes from a branch.

### Activation

The deploy workflow, `.github/workflows/deploy.yml`, is committed disabled. It runs only when:

- the repository variable `CF_DEPLOY_ENABLED` is exactly `true`. Unset or `false` skips the job;
- the GitHub environment `production` holds `CLOUDFLARE_API_TOKEN` (account-scoped: Workers Scripts edit and D1 edit; the cutover adds Zone > Workers Routes > Write for the one zone) and `CLOUDFLARE_ACCOUNT_ID`, and its deployment branches are limited to `master`.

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

## Cutover, failover and fail-back

Three procedures share the same tools. **Cutover** moves the production hostname and the home-box data to the Worker, once. **Failover** serves the production hostname from the home box through a Cloudflare Tunnel. **Fail-back** pushes the home-box data to Cloudflare again and returns the hostname to the Worker.

The owner runs every step here. Copying is not synchronization: exactly one side is authoritative at any time, and nothing merges two sets of edits.

### Status

- [ ] Production hostname chosen: ______ (the cutover pull request below needs it)
- [ ] Push rehearsed against a disposable D1 database and R2 bucket; limits, atomicity and sequence marks accepted
- [ ] Deploy token gained **Zone > Workers Routes > Write** for this zone only
- [ ] Cutover done and accepted
- [ ] Tunnel created and its four checks passed; fallback limits accepted (see "What fallback does not give you")
- [ ] Failover and fail-back drill done, reverted, and logged below

Until the last box is ticked, the fallback is prepared but untested. Do not count on it.

### Push settings

`scripts/push-to-cf.mjs` runs on a machine you trust with Node 26, the repository and `pnpm install`: the laptop or the home host, not the container. D1 goes through your personal `pnpm exec cf auth login`. R2 needs its own key pair.

- Create an R2 API token with **Object Read & Write**, limited to the `portfolio-media` bucket. The script only lists, reads and creates objects that do not exist, but the key can also overwrite and delete. Revoke it after each use if you do not expect another push soon.
- Keep the settings in a private file outside the repository (mode 0600). Never add the push keys to `.env`, `compose.yaml`, GitHub or the Worker.

```sh
CF_ACCOUNT_ID=<account id>
CF_D1_DATABASE_ID=<D1 UUID>
CF_R2_BUCKET=portfolio-media
CF_PUSH_R2_ACCESS_KEY_ID=<key id>
CF_PUSH_R2_SECRET_ACCESS_KEY=<secret>
CF_PULL_TOKEN=<pull token>
```

Privacy: rows travel as SQL in the arguments of the `cf` process, so other users of that machine could read them while it runs, and D1 query observability may keep them. Use a machine only you log in to.

### What the push does

`node --env-file=<private-env> scripts/push-to-cf.mjs` is a dry run: it reads both sides, prints counts and writes nothing. `--apply` writes, in this order:

1. Reads the whole snapshot, checks that migrations, tables, table, index and trigger definitions are identical on both sides, checks that media present on both sides has the same bytes, and plans every statement. Any refusal happens here, before anything changes.
2. Records a D1 Time Travel bookmark and prints it. **Save it**: it is the undo point.
3. Creates the media missing from R2 with `If-None-Match: *`. Existing objects are never overwritten; objects that exist only in R2 stay.
4. Checks the migrations again, then deletes and inserts every row of all 23 application tables, sessions, login attempts and messages included, and sets the AUTOINCREMENT marks. `__drizzle_migrations` is not touched.

The dry run says whether the replacement is one atomic request or several. With several, a failure in the middle can leave the site empty, which is why every address stays fenced until the check at the end passes.

`DATA_DIR` is required and must be a snapshot made by `backup.mjs` (or a pulled one), never the live `/data`: the script recognizes a snapshot by its `manifest.json`, and cannot tell whether an app still has some other database open. It refuses:

- a media file whose contents do not match its name (a damaged copy);
- a folder without `manifest.json`, or whose database size or number of uploads differs from it (an incomplete copy), a WAL database, a symlink or an unexpected file in `uploads/`;
- a text value holding a NUL character, or an integer beyond 2^53. D1's SQL export cannot carry either, so no later pull could match. The message names the table and column; fix the row on the home box and take a new snapshot;
- a row whose SQL statement is above 100,000 bytes, D1's limit. A post counts its Markdown and its rendered HTML together. Shorten or split the post.

Limits, checked on 2026-12-21: 100 KB per SQL statement, 2 MB per row, 30 seconds per batch call, 10 Time Travel restores per 10 minutes, 30 days of Time Travel on Workers Paid ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/)). Check them again before a cutover.

### Check a push

`scripts/compare-cf-data.mjs` compares the pushed snapshot with a pull taken afterwards: every cell of every table, migration tracking, table, index and trigger definitions, AUTOINCREMENT marks, and the bytes of every media file. It prints table names, counts and `ok` or `MISMATCH`, and exits 1 on any mismatch. It needs a pull taken **before** the push too, because objects that were already in R2 are expected to remain. It refuses pulls from two different databases, and a post-push pull that is not the newest of the three.

Use one private work folder for the whole operation, with a separate root for each pull. Two pulls on the same UTC day in one root would delete the first.

```bash
W="<private-folder>"          # outside the repository, mode 0700
S="$W/source/<stamp>"         # the frozen home-box snapshot, copied from /backups
ENV="<private-env-path>"
```

Run these **one at a time**. Go on only when the previous one succeeded; pasting them together would push even after a failed pull.

1. The state before the push. It must print `pull-prod: <stamp> written`:

   ```bash
   BACKUP_DIR="$W/pre" node --env-file="$ENV" scripts/pull-prod.mjs
   ```

2. List the messages that exist only on Cloudflare. **The push deletes them, and the comparison does not report them.** Keep the ones you want before you go on (an empty table means there are none):

   ```bash
   node --input-type=module -e 'import { createClient } from "@libsql/client"; const [cf, home] = process.argv.slice(1).map((d) => createClient({ url: `file:${d}/portfolio.db` })); const q = "select created_at, email, subject, body from contact_messages order by created_at"; const known = new Set((await home.execute(q)).rows.map((r) => JSON.stringify(Object.values(r)))); console.table((await cf.execute(q)).rows.filter((r) => !known.has(JSON.stringify(Object.values(r)))))' "$W/pre/<stamp>" "$S"
   ```

   Edits made in the Worker's admin are lost in the same way. If you made any, stop and copy them by hand first.

3. The dry run. Read the counts, and whether the replacement is atomic:

   ```bash
   DATA_DIR="$S" node --env-file="$ENV" scripts/push-to-cf.mjs
   ```

4. The push. Save the bookmark it prints:

   ```bash
   DATA_DIR="$S" node --env-file="$ENV" scripts/push-to-cf.mjs --apply
   ```

5. The state after the push:

   ```bash
   BACKUP_DIR="$W/post" node --env-file="$ENV" scripts/pull-prod.mjs
   ```

6. The comparison. The last line must be `compare-cf-data: OK`:

   ```bash
   node scripts/compare-cf-data.mjs "$S" "$W/post/<stamp>" "$W/pre/<stamp>"
   ```

Do all six before anyone logs in or sends a message, because both change rows. The folder holds private data, and `$W/pre` is the only copy of what the push replaced. Keep it until the operation is accepted and you need nothing from it, then delete the folder, except the snapshot you archive.

### If a push fails

Keep every fence up. Never resume a half-finished push by hand. Read the stage in the message:

- **Before the bookmark line:** nothing changed. Fix the cause and start again.
- **`r2 put` or `r2 get`:** D1 is unchanged. Some media may have been added, which is harmless.
- **`different bytes`:** an object in R2 has the name of a local file but other contents. D1 is unchanged. Names come from the contents, so one copy is damaged or something else wrote it. Find out which before you continue; the push never overwrites it.
- **`d1 batch N of M`:** D1 may be partly replaced or empty, and a timeout does not prove the batch failed. Either rerun the whole push (it replaces everything, so a rerun is safe), or undo it with the saved bookmark: `pnpm exec cf d1 time-travel restore <UUID> --bookmark <BOOKMARK>`, then type the confirmation and save the previous bookmark it prints. Writes made after the bookmark are lost. R2 additions stay.

### Rehearse the push (before the first cutover)

This proves the remote limits, atomicity and sequence marks without touching production.

1. Create a throwaway database and bucket: `pnpm exec cf d1 create --name portfolio-rehearsal` and `pnpm exec cf r2 buckets create --name portfolio-rehearsal`.
2. In a scratch worktree (`git worktree add --detach /tmp/push-rehearsal`, then `pnpm install` there), edit `cloudflare.config.ts` to the throwaway UUID and bucket name. Never commit this edit. **Check the UUID twice**: this file decides which database is replaced.
3. Make a second private env file with the throwaway identifiers and keys for the throwaway bucket. The pull token must be able to read that bucket too.
4. `pnpm db:migrate:cf --remote`, then do the six steps of "Check a push" with a real home-box snapshot. Expect `compare-cf-data: OK`.
5. Repeat steps 4 to 6 of "Check a push". The second push must create 0 media files. Compare with the **new** `$W/post/<stamp>`, not the first one.
6. Atomicity, after the comparison. Add a marker row: `pnpm exec cf d1 raw <throwaway-UUID> --sql "INSERT INTO login_attempts (ip_hash, created_at) VALUES ('marker', 1)"`. Then `pnpm exec cf d1 raw <throwaway-UUID> --batch '[{"sql":"DELETE FROM login_attempts"},{"sql":"DELETE FROM nowhere"}]'` must fail, and `pnpm exec cf d1 raw <throwaway-UUID> --sql "SELECT count(*) FROM login_attempts WHERE ip_hash = 'marker'"` must still show 1.
7. Note the batch count, the largest batch and the duration in the log below. Empty the bucket in the dashboard (only an empty bucket can be deleted), then delete the bucket, the database, the keys and the worktree.

Any failure stops the cutover.

### The fence

Copying is safe only while nobody can write. Contact messages, logins and sessions write too, so blocking the admin alone is not enough.

- **Production hostname.** A WAF custom rule on the zone, action Block, expression `http.host eq "<hostname>"`. To let only yourself in for a smoke test, change it to `http.host eq "<hostname>" and ip.src ne <your public address>`. Check from a phone on mobile data that it answers 403. The rule only sees traffic that Cloudflare proxies: a hostname with no DNS record yet, or with a "DNS only" record, cannot answer 403. In that case make sure that nothing serves it, and check the 403 as soon as the Worker or the tunnel holds the hostname, before you open the rule for anyone.
- **workers.dev and preview URLs.** The zone rule does not cover them. In the dashboard, on the Worker, under Settings > Domains & Routes, disable both. Check that `https://portfolio.hanthony.workers.dev/healthz` and any preview address no longer answer.
- **Home box.** Before a cutover or fail-back: `docker compose stop app`, then take the last backup from the stopped app. Nothing can write to a stopped container.
- **Deploys.** Set `CF_DEPLOY_ENABLED` to `false`. Then, in the Actions tab, wait for or cancel every Quality and Deploy run on `master` that is running, queued, pending or waiting for approval: a Deploy run that was already admitted ignores the variable. Merge nothing, and run no `pnpm deploy:cf` from any laptop, which the variable does not block either. A deploy re-applies `cloudflare.config.ts`: it reopens workers.dev or takes the hostname back, and outside a terminal it can replace an existing DNS record without asking.
- **Cron.** Comment out the nightly line, then check that no run is still active: `docker compose top app` shows no `backup.mjs` or `pull-prod.mjs`. No backup, pull or restore may overlap.
- **Drain.** The fence stops new requests, not those already inside the Worker: a contact message waiting for Turnstile or the mail service, or an upload being stored, is saved afterwards. Go on only when two pulls taken at least five minutes apart hold the same database: `shasum -a 256 "$W"/drain1/*/portfolio.db "$W"/drain2/*/portfolio.db` (each pull in its own `BACKUP_DIR`) shows the same checksum twice. If they differ, something still writes: find it, and repeat. The second pull can serve as the pull from before the push. When D1 does not answer, this check is impossible, and the late writes are part of what you lose.

### The cutover pull request

The hostname lives in two files that must change together. The preflight refuses to deploy if they disagree, or if workers.dev or preview URLs stay open.

`package.json`:

```json
"build:cf:prod": "SITE_URL=https://<hostname> pnpm build:cf",
```

`cloudflare.config.ts`, in `worker`, replacing `workersDev: true`:

```ts
domains: ["<hostname>"],
workersDev: false,
previewUrls: false,
```

Leave `SITE_URL: bindings.text(process.env.SITE_URL ?? …)` as it is; it is a plain value, not a secret. In the same pull request, replace the workers.dev address in `README.md` and at the start of "Cloudflare (workers.dev)" in this file. Keep it in "The fence": that is the address you must check is closed. Before it is merged: `pnpm check`, both e2e targets, and your own test of the branch on an isolated copy at port 4322.

**Merging this pull request is the cutover.** Do not merge it outside the procedure below.

### Cutover

Before the window:

1. The rehearsal passed, and the cutover pull request is green and approved. Any later change to it means testing it again.
2. The zone is active on Cloudflare. Export its DNS records, mail included.
3. Add **Zone > Workers Routes > Write**, limited to this zone, to the deploy token, and confirm the scope by reading the token's policy in the dashboard. Without it the deploy cannot attach the domain.
4. Add the production hostname to the Turnstile widget.
5. Create the tunnel ("Set up the tunnel") and pass its checks, so a rollback has somewhere to go.
6. Decide which side is authoritative. Normally that is the home box. What the Worker holds is replaced; step 2 of "Check a push" is where you save its messages.
7. To launch with the opening soon page, follow ["Launch with the opening soon page"](#launch-with-the-opening-soon-page) and switch it on **on the home box, before its last backup** (step 2 of the window). The push replaces everything on Cloudflare with the home box's data, this setting included, so a switch set on the Worker would be lost.

In the window:

1. Raise the fence: deploys, cron, the hostname rule, then workers.dev and previews. Drain.
2. Stop the home app, then take its last backup, so nothing can be written after the snapshot: `docker compose stop app`, then `docker compose run --rm --no-deps app node scripts/backup.mjs`. Note the stamp it prints.
3. Copy that snapshot out of the volume: `mkdir -p "$W/source"`, then `docker compose cp app:/backups/<stamp> "$W/source/"` (it works while the app is stopped). If you push from another machine, copy the whole `<stamp>` folder there. Archive a second copy outside `/backups`, where rotation cannot delete it.
4. Do the six steps of "Check a push". Continue only on `compare-cf-data: OK`.
5. Prepare the way back: put the post-push pull on the home box, as in "Bring a pull to the home box".
6. If a DNS record already uses the production hostname, write down its type, target and proxy setting, then remove only that record. A custom domain cannot be created over an existing record.
7. Set `CF_DEPLOY_ENABLED` to `true`, merge the cutover pull request, and wait for Quality and then Deploy to pass for that exact commit. The migration step must have nothing to apply. Then set the variable back to `false`, whether the deploy passed or not.
8. In the dashboard, check that the Worker owns the hostname, that its certificate is active, and that workers.dev and preview URLs are still off. Check that the hostname answers 403 from mobile data.
9. Open the rule for your own address only and check: `/healthz`, each public language (`/en`, `/fr`, `/vi`; one that is turned off redirects to a public one), `/sitemap.xml` and the canonical links (production hostname), `/admin/login` with the authenticator code, one `/media/<key>`, `/en/resume.pdf`, and a real message from `/en/contact` that reaches your inbox. With the opening soon page on, check signed out first: `/en/projects` must land on `/en`, `/sitemap.xml` lists only home pages, and `/en/resume.pdf` redirects to `/en` until you sign in. Until Resend works, the message cannot reach your inbox: it must appear in `/admin/messages` as failed, with "CONTACT_TO is not set".
10. Delete the zone rule and check from another connection. Set `CF_DEPLOY_ENABLED` to `true`.
11. Home box: it is now staging and fallback. Make sure `SITE_URL` in `.env` is its LAN address, then `docker compose up -d`.
12. Cron: replace the `backup.mjs` line with the `pull-prod.mjs` line ("Cron: three states"). Run one pull by hand and check the log the next morning.

#### Giving up

**While the Worker does not own the hostname** (before step 7, or when the deploy failed; check in the dashboard, because a failed deploy can still have attached it):

1. Set `CF_DEPLOY_ENABLED` to `false`, then cancel or wait for every Quality and Deploy run, those waiting for approval included. An admitted run ignores the variable and could attach the hostname later. Only then check who owns the hostname. If the cutover pull request is merged, revert it with a pull request before any other deploy: until then every deploy would attach the hostname.
2. Leave workers.dev and previews **off**. The home box does not need them, and the zone rule does not cover them. After a failed push, D1 can be half replaced or empty. Reopen workers.dev only when D1 is known to be good: `compare-cf-data: OK`, or the bookmark restored and the content checked.
3. `docker compose start app`, and put back the DNS record you removed. If you switched the opening soon page on for the launch and the home box should show the full site, switch it off again in `/admin/site`.
4. Check the home box at its LAN address. If the hostname was public before the window, also change the rule to let only your address in, and check that the hostname answers from the home box as it did. Then delete the rule and restore the `backup.mjs` cron line.

The home box was never changed, so it loses nothing.

**Once the Worker owns the hostname:** fix the problem behind the rule, or use "Failover" with the pull from step 5 of the window. If the Worker has accepted new messages or edits since that pull, take a new one first.

### Bring a pull to the home box

A failover restores a pull made on Cloudflare's data, not a home backup. Keep the chosen one in its own root, `/backups/failover`, where the nightly rotation does not look. These commands work while the app is stopped, when `docker compose exec` does not.

```bash
docker compose run --rm --no-deps -T app mkdir -p /backups/failover
# a pull that is already in /backups:
docker compose run --rm --no-deps -T app cp -a /backups/<stamp> /backups/failover/
# or a pull in the work folder, copied to this machine first:
docker compose cp "$W/post/<stamp>" app:/backups/failover/
# or a new pull, straight into that root:
docker compose run --rm --no-deps -T -e BACKUP_DIR=/backups/failover app node scripts/pull-prod.mjs
# check: the stamp is listed with "(pulled)"
docker compose run --rm --no-deps -T -e BACKUP_DIR=/backups/failover app node scripts/backup.mjs list
```

A new pull in that root removes an older one of the same day. If the copied files are not readable by the container's user, `list` or the restore fails with `EACCES`: `chown` the copy to `APP_UID:APP_GID`.

After any copy, check that no media file was damaged. Names come from the contents, so this prints nothing but `media ok` when all is well (the restore itself checks the database):

```bash
docker compose run --rm --no-deps -T app sh -c 'cd "/backups/failover/$1/uploads" && for f in *; do [ -e "$f" ] || continue; case "$(sha256sum "$f")" in "${f%.*}"*) ;; *) echo "damaged: $f"; bad=1;; esac; done; [ -z "$bad" ] && echo "media ok"' sh <stamp>
```

### Set up the tunnel

Once, on the Linux home host. `compose.tunnel.yaml` is separate from `compose.yaml` so that it can never recreate the app. It uses host networking, which Docker Desktop on macOS does not provide in the same way.

1. Install `cloudflared` on the host, then in a private terminal: `cloudflared tunnel login` and `cloudflared tunnel create portfolio-fallback`. This routes nothing yet.
2. Make a private folder outside the repository. Put the credentials JSON there, and a `config.yml`:

   ```yaml
   tunnel: <tunnel-id>
   credentials-file: /etc/cloudflared/credentials.json
   ingress:
     - hostname: <hostname>
       service: http://<home-address>:4321
     - service: http_status:404
   ```

   `<home-address>` is `127.0.0.1` when `PORT_BIND` is a bare port. If `PORT_BIND` names a LAN address, use that address. Do not change `PORT_BIND` for the tunnel. The `credentials-file` path is the one inside the container.

3. Both files belong to `APP_UID:APP_GID` (65532 by default) with mode 0600: `sudo chown <APP_UID>:<APP_GID> <files> && sudo chmod 600 <files>`, with the same numbers as in `.env`.
4. In `.env`: `CF_TUNNEL_CONFIG=<absolute path to config.yml>` and `CF_TUNNEL_CREDENTIALS_FILE=<absolute path to the JSON>`.
5. Check all four. The first does not read the credentials, so the second does, as the same user:

   ```bash
   docker compose -p portfolio-fallback -f compose.tunnel.yaml --profile fallback run --rm --no-deps tunnel tunnel --config /etc/cloudflared/config.yml ingress validate   # OK
   docker compose run --rm --no-deps -T -v "<absolute path to the JSON>:/c.json:ro" app node -e 'JSON.parse(require("fs").readFileSync("/c.json")); console.log("credentials ok")'
   curl -fsS http://<home-address>:4321/healthz    # ok
   cloudflared tunnel info portfolio-fallback      # needs cert.pem; names the tunnel
   ```

6. In the Cloudflare dashboard, open the domain, then Network, and turn on **IP Geolocation**. It adds the `CF-IPCountry` header, which `/` uses to open the language of the visitor's country. Without it, visitors through the tunnel get their browser's language.

Two different secrets are involved. The credentials JSON runs the tunnel. `cert.pem`, written by `cloudflared tunnel login`, is what `cloudflared tunnel route dns` needs to move the hostname, and it can change DNS for the zone. Keep it private (mode 0600) on the home host. If you prefer to delete it, you must log in again **before** you detach the Worker in a failover, or the hostname stays down.

To revoke the tunnel: `cloudflared tunnel delete portfolio-fallback`, then create a new one.

### What fallback does not give you

Decide whether you accept these before you rely on it, and write the decision in the log.

- **Shared limits.** The app sees every visitor at cloudflared's own address. Five failed logins by anyone block the admin login for everyone for 15 minutes, and all visitors together can send three contact messages per hour.
- **Session cookie without `Secure`.** The app sees plain HTTP from the tunnel, so the cookie lacks that flag even though visitors use HTTPS.
- **Lost writes.** Production changes since the last completed pull are missing, up to a day.
- **Cloudflare itself.** The tunnel, DNS and certificates are Cloudflare's. It covers an outage of Workers, D1 or R2, not of Cloudflare. For that you would move DNS to another provider and expose the home box another way; nothing here prepares it.

Trusting forwarded headers would fix the first two. It changes authentication, so it needs its own pull request and your approval.

### Failover

1. On the home host, check that you can move the hostname: `cloudflared tunnel info portfolio-fallback` must work. If it cannot find the origin certificate, run `cloudflared tunnel login` now.
2. Raise the fence, except the home box: deploys (drained, including queued runs), cron, the hostname rule, workers.dev and previews off. Drain.
3. If D1 and R2 still answer, take a new pull into `/backups/failover`. Otherwise copy the newest completed pull there ("Bring a pull to the home box"). Write down its age: that is how much you lose. Do not run `backup.mjs` into `/backups` to save staging work: rotation keeps one snapshot per day, so it can delete the pull you need. The restore keeps the staging data in `/data/pre-restore-<stamp>/`.
4. In `.env`, set `SITE_URL=https://<hostname>`, and check the `ADMIN_*`, mail and Turnstile values.
5. Restore, and start the app only if that worked:

   ```bash
   docker compose stop app
   docker compose run --rm --no-deps -T -e BACKUP_DIR=/backups/failover app node scripts/backup.mjs restore <stamp> && docker compose up -d
   ```

   Wait for `healthy`, and check the content and one image on the LAN.

6. Start the tunnel and check that it is connected:

   ```bash
   docker compose -p portfolio-fallback -f compose.tunnel.yaml --profile fallback up -d --no-deps tunnel
   curl -fsS http://127.0.0.1:20241/ready
   ```

7. Detach the custom domain from the Worker in the dashboard, which also removes its DNS record, then immediately: `cloudflared tunnel route dns portfolio-fallback <hostname>`. If it reports an existing record, stop and look at it. Do not use `--overwrite-dns`. If you cannot create the route, attach the domain to the Worker again in the dashboard rather than leaving the hostname with neither.
8. Check that the hostname answers 403 from mobile data. Then open the rule for your own address and check, from outside the LAN: `/healthz`, each public language (one that is turned off redirects), canonical links, an image, the résumé PDF, a login with the authenticator code, one small edit, and one contact message that arrives.
9. If D1 answers, take one more pull into `$W` and compare its checksum with the pull you restored, as in "Drain". A difference is a write that landed late: copy it by hand now, or start again from step 3.
10. Delete the zone rule. Put the `backup.mjs` cron line back, run one backup and check it. The home box is now authoritative.

Keep deploys disabled for as long as the home box serves, from laptops too. Any deploy would take the hostname back.

### Fail-back

1. On the home host, `cloudflared tunnel info portfolio-fallback` must work, or run `cloudflared tunnel login` now: you need it to go back. Then raise the hostname rule and comment out the cron line. Confirm that no backup or deploy is running, queued or waiting, and that workers.dev and previews are closed.
2. Both sides must be at the same migration. If `master` moved during the outage, bring both to it on purpose first; the push refuses a mismatch.
3. `docker compose stop app`, then `docker compose run --rm --no-deps app node scripts/backup.mjs`. Copy the snapshot to `$W/source/` and archive a second copy, as in step 3 of the cutover window.
4. Do the six steps of "Check a push". On any failure, go back to the home box (below).
5. Delete the tunnel's DNS record for the hostname in the dashboard. The custom domain cannot be created while it exists.
6. On a clean `master` equal to `origin/master`, run `pnpm deploy:cf`. It attaches the domain from `cloudflare.config.ts`, and it is the only deploy allowed now. Whatever it reports, check in the dashboard whether the Worker owns the hostname. If it does not, run it again or go back to the home box.
7. Repeat steps 8 and 9 of the cutover window. Also check that the edits and messages made during the fallback are there. If something fails, fix it behind the rule or go back to the home box.
8. Repeat step 10 of the window: delete the rule, enable deploys. From here the Worker is authoritative.
9. Stop the tunnel: `docker compose -p portfolio-fallback -f compose.tunnel.yaml --profile fallback stop tunnel`. It stays stopped after a reboot.
10. Set the home `SITE_URL` back to its LAN address, `docker compose up -d`, and replace the cron line with the `pull-prod.mjs` line. Run one pull and check the next night's.

**Going back to the home box** (any time before step 8, while the rule is up): `docker compose start app`. If the Worker owns the hostname, detach it in the dashboard. If the tunnel's DNS record is gone, run `cloudflared tunnel route dns portfolio-fallback <hostname>`. Check through your own address that the home box answers, then delete the rule and restore the `backup.mjs` cron line. Deploys stay off, and workers.dev stays closed. Messages you sent to the Worker in step 7 exist only there.

Exactly one of the Worker and the tunnel may hold the hostname before you lift the rule.

### Drill

After the cutover is accepted, do one failover and one fail-back on the real hostname, in one sitting. It is not finished until the tunnel is stopped, the zone rule is gone, deploys are on, and the next nightly pull has succeeded.

| Date | Operation | Snapshot age | Batches, largest, time | Result | Fallback limits accepted |
| ---- | --------- | ------------ | ---------------------- | ------ | ------------------------ |
|      |           |              |                        |        |                          |
