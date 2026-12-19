# Operations (home box, LAN only)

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

Record the drill: date, snapshot name, result, in the log below.

| Date | Snapshot | Drill script | Real restore | Notes |
| ---- | -------- | ------------ | ------------ | ----- |
|      |          |              |              |       |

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
