# Portfolio v5 Phase 8: LAN Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the home-box deployment safe to rely on: nightly online backups with 7-day rotation, a restore path exercised end to end, an operations runbook, a polish and audit pass over the public and admin pages, and the release-boundary checklist (spec §14) as the owner's last task.

**Usable result:** `docker compose exec -T app node scripts/backup.mjs` writes a dated snapshot (database via `VACUUM INTO`, plus `uploads/`) into `/backups` while the site keeps serving, and keeps the 7 most recent days. `scripts/backup.mjs restore <name>` replaces the data with a snapshot (current data is moved aside, never deleted). `bash scripts/restore-drill.sh` proves backup → change → stop → restore → start → health on throwaway volumes. `docs/operations.md` is the runbook. `pnpm e2e` includes 320 px / zoom / keyboard / theme-flash / reduced-motion checks. The audit findings are fixed in separate commits and recorded in `docs/polish-audit.md`.

**Architecture:** One plain-ESM script, `scripts/backup.mjs` (no TypeScript, like `scripts/migrate.mjs`), exports pure helpers (`snapshotName`, `parseSnapshotName`, `backupsToDelete`) and the I/O functions (`runBackup`, `runRestore`, `listSnapshots`); a small CLI runs them when the file is the entry point. The snapshot database is made with SQLite's `VACUUM INTO` through a second `@libsql/client` connection, which is consistent while the app writes. Backups live in a second mount, `/backups` (named volume `portfolio-backups`, or `HOST_BACKUP_DIR` bind on another disk), so they survive `docker compose up -d --build` and `docker compose down`. The host cron line calls `docker compose exec -T app node scripts/backup.mjs`.

**Tech Stack:** Node 24 ESM script, `@libsql/client` 0.18, Vitest 5, Playwright 1.66, Docker Compose, Bash, the `impeccable` and `design-taste-frontend` skills for the audit.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§11 Backups, §13 presentation checks, §14 release boundary)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md` (the parent wins on conflict; edit both together)

**Branch:** `20261218-portfolio-v5-phase-8-lan-release` (already created from `master` at `1e30a18`, the Phase 7 merge).

**Depends on (by contract name):**

- Phase 1: `Dockerfile` stages `base`/`build`/`runtime` with `/data` created and chowned to uid/gid 65532, `ENV NODE_ENV=production DATA_DIR=/data PORT=4321 HOST=0.0.0.0`; `compose.yaml` service `app` (`container_name: portfolio`, `user: "${APP_UID:-65532}:${APP_GID:-65532}"`, `${HOST_DATA_DIR:-portfolio-data}:/data`, fixed-name volume `portfolio-data`, healthcheck on `/healthz`) whose header already has a basic backup note; `.env.example` (`SITE_URL`, `PORT_BIND`, `HOST_DATA_DIR`, `APP_UID`, `APP_GID`); `scripts/image-smoke.sh`; `.github/workflows/quality.yml`.
- Phase 2: `scripts/migrate.mjs` (same ESM style), the `COPY drizzle` / `COPY scripts/migrate.mjs` lines in the runtime stage, `DATA_DIR/portfolio.db` and `DATA_DIR/uploads/`, `src/pages/healthz.ts` (503 until the database answers), the `tags` table.
- Phase 3: `scripts/admin-hash.ts` (`pnpm admin:hash`), `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH` in `.env`, `e2e/fixtures.ts` (`login`, `resetAuthState`).
- Phases 5–7: public routes `/:locale`, `/projects`, `/blog`, `/about`, `/resume`, `/contact` (via `src/lib/routes.ts`), theme script (`localStorage.theme`, `<html data-theme>`), admin pages `/admin`, `/admin/{profile,experience,skills,resume,tags,projects,posts,messages}`, `RESEND_API_KEY`/`MAIL_FROM`/`CONTACT_TO`.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders.
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `npx --yes prettier@3 --check <file>`.

Phase 8 additions:

- `scripts/backup.mjs` is plain JavaScript with JSDoc, imports only Node built-ins and `@libsql/client` (a production dependency since Phase 2), and never touches `src/`. It runs inside the production image as uid 65532.
- A backup never stops the app and never deletes anything it did not create by name: rotation only removes names matching the snapshot pattern or `.partial-*`.
- Restore never deletes data: the current `portfolio.db` (and `-wal`/`-shm`/`-journal`) and `uploads/` are moved to `DATA_DIR/pre-restore-<stamp>/`.
- Audit fixes are separate commits (`fix(a11y): …`, `fix(ui): …`), never folded into the doc or test commits.
- `docs/operations.md` documents only commands that were run in this phase.

## Review Focus

None of the parent's five items (publishing leaks, English-first rule, admin guard, markdown XSS, lost contact messages) is changed by this phase; their tests stay green in `pnpm check`. Phase-local items:

- **L1. A backup taken while the app is writing is a consistent, restorable database, the app's writes wait for it instead of failing, and a failed backup never removes older ones.** Tests `"a write waits for another process's read instead of failing with SQLITE_BUSY"` (Task 8.0), `"backup snapshots a live WAL database and its uploads"` and `"a failed backup leaves no snapshot and removes nothing"`.
- **L2. Rotation keeps exactly the newest snapshot of the 7 latest days and never deletes foreign files.** Tests `"rotation keeps the newest snapshot of each of the seven latest days"`, `"rotation ignores foreign names and clears leftover partial snapshots"`, `"nine nightly backups leave seven snapshots"`.
- **L3. Restore is reversible and refuses anything that is not a snapshot name.** Tests `"restore moves the current data aside and brings the snapshot back"`, `"restore refuses a name that is not a snapshot"`; `scripts/restore-drill.sh` exercises it in the real image.

## File map (this phase)

| File                                                                   | Responsibility                                                                         | Task |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---- |
| `src/lib/server/db/client.ts`, `test/db/client.test.ts`                | App connection waits up to 5 s for a lock (busy timeout)                               | 8.0  |
| `scripts/backup.mjs`, `test/scripts/backup.test.ts`                    | Snapshot, rotate, list, restore; pure `backupsToDelete`                                | 8.1  |
| `Dockerfile`, `compose.yaml`, `.env.example`, `scripts/image-smoke.sh` | `/backups` mount owned by 65532, script in the image, `HOST_BACKUP_DIR`, `BACKUP_KEEP` | 8.2  |
| `scripts/restore-drill.sh`                                             | Backup → change → stop → restore → start → health on throwaway volumes                 | 8.3  |
| `docs/operations.md`, `compose.yaml` (header)                          | Runbook and release checklist                                                          | 8.4  |
| `e2e/release-polish.spec.ts`                                           | 320 px, zoom, keyboard focus, theme flash, reduced motion checks                       | 8.5  |
| `docs/polish-audit.md` plus fix commits                                | `impeccable` audit/polish and `design-taste-frontend` gate results                     | 8.6  |
| `README.md`                                                            | Links to the runbook, backup commands                                                  | 8.7  |

## Builder calls made in this plan

- **Backups go to a second mount, `/backups`, not `/data/backups`.** A folder inside `/data` dies with the data volume and would be copied into its own next snapshot. `/backups` is `${HOST_BACKUP_DIR:-portfolio-backups}`: by default a named volume (survives rebuilds and `down`, same disk), and the runbook tells the owner to set `HOST_BACKUP_DIR` to a folder on a second disk (spec §11).
- **Ownership of the new volume.** The image creates `/backups` and chowns it to 65532 next to `/data`. Docker copies that ownership into a named volume the first time it is mounted (verified in the spike); a volume mounted at a path the image does not contain would be root-owned and unwritable. A `HOST_BACKUP_DIR` bind keeps the host's ownership: the runbook says `sudo chown "$(id -u):$(id -g)" <dir>` and to match `APP_UID`/`APP_GID` (same rule as `HOST_DATA_DIR`).
- **`BACKUP_DIR=/backups` is an image `ENV`**, so `docker compose exec` and `docker compose run` need no flag. `BACKUP_KEEP` (default 7) is passed through compose.
- **`VACUUM INTO`, not `sqlite3 .backup`** (spec §11 already says so), through `@libsql/client`: the image has no `sqlite3` binary and adding one is more attack surface than a script using the dependency already installed. `VACUUM INTO` is a transactionally consistent copy that works against a live database, and refuses to overwrite its target, so the script writes into a `.partial-<name>` folder, checks `PRAGMA integrity_check` on the copy and renames it into place (an interrupted run never looks like a good backup).
- **Names are UTC stamps**, `2026-12-14T031509Z` (sortable, no colons so they are safe on any filesystem). Rotation counts **days**, not files: the newest snapshot of each of the 7 latest UTC days is kept, so a manual extra backup does not push out a nightly one. Rotation runs after a successful backup only.
- **Copy order.** Database first, then `uploads/`: media keys are content hashes and never change, so every file the snapshot's rows reference already exists when the copy of `uploads/` is taken (a file uploaded in between is merely extra).
- **Restore is a command of the same script** (`restore <name>`), run in a one-off container while the app is stopped: `docker compose stop app && docker compose run --rm --no-deps app node scripts/backup.mjs restore <name> && docker compose up -d`. It checks the snapshot with `integrity_check` first, moves current data to `DATA_DIR/pre-restore-<stamp>/` and copies the snapshot in. The migration on the next start brings an older snapshot up to the current schema.
- **`pnpm admin:hash` in the box setup uses a one-off container built from the `build` stage** (`docker build --target build -t portfolio-tools . && docker run --rm -it portfolio-tools pnpm admin:hash`), because the runtime image deliberately has no `src/` or TypeScript scripts. Host Node 24 + `pnpm install` is the alternative; both are in the runbook.
- **The drill is a script on throwaway volumes** (`scripts/restore-drill.sh`), so it can run on the box without touching real data and anyone can repeat it after changing the backup code. Restoring a real snapshot is documented separately.
- **The app's database client gets a 5 s busy timeout (Task 8.0).** Production runs SQLite in its default rollback-journal mode (`pragma journal_mode` on the owner's `data/portfolio.db` is `delete`; nothing sets WAL). `VACUUM INTO` holds a read lock for the whole copy, and `createDb` has no `timeout`, so every app write during a backup failed at once with `SQLITE_BUSY` (measured 2026-12-18: backup in a second process, 331 of 335 writes failed in `delete` mode, 0 in WAL, 0 with `timeout: 5000`). A failed contact insert is a lost message. The fix is one option on `createClient` (Web-portable; D1 later ignores it). Switching to WAL was rejected: a bigger change to the storage format, with `-wal`/`-shm` files to carry through backups and restores, for no gain at this traffic.
- **No `@axe-core/playwright`.** A new dependency would need `minimumReleaseAge` handling and a lockfile change in a polish phase. The automated checks are the ones the spec names (320 px, zoom, keyboard, theme flash, reduced motion); contrast is already unit-tested in Phase 5 (`"text and control colours meet WCAG AA in both themes"`), and the `impeccable audit` pass covers admin contrast by hand.
- **200% zoom** is checked as a 640 px wide viewport (a 1280 px desktop at 200%) and 320 × 256 (400%, WCAG 1.4.10 reflow); both must not scroll sideways.

## Checked on the real repo (2026-12-18, `master` at `1e30a18`)

- Task 8.1's test and script, copied verbatim: `pnpm vitest run test/scripts/backup.test.ts` → 9 passed; `biome check` on both files clean; `pnpm typecheck` 0 errors. The Step 5 CLI run prints exactly the documented lines; `restore nope` exits 1 with `backup: not a snapshot name: nope`.
- Task 8.2 Step 1's Dockerfile edits plus Task 8.3's drill, verbatim, in a throwaway worktree: `restore-drill: OK (…, 2 tags -> 1, later data kept in pre-restore-…)`, exit 0. `tags` has only `id` and `created_at`.
- `docker build --target build -t portfolio-tools .` then piping two passwords into `docker run --rm -i portfolio-tools pnpm --silent admin:hash` prints `pbkdf2_sha256:100000:…` (the interactive `-it` prompt was not tried).
- `docker compose run --rm --no-deps app …` works while the fixed-name `portfolio` container exists (the one-off gets its own name) and runs as 65532.
- Task 8.5's spec, verbatim, in `pnpm e2e:docker`: 9 passed, 1 failed, and that failure is a bug in the test: `/admin/login` has exactly 3 tab stops and the spec demanded more than 3 (fixed below). Overflow at 320/640/320×256 on public and admin pages, reduced motion, and the theme check already pass.
- **Found:** app writes fail with `SQLITE_BUSY` during a backup (see the Builder call; Task 8.0 fixes it, RED/GREEN checked with the test in Task 8.0).
- **Found:** the taste gate accepts `--kind` only from `tech|software|gaming|product|place|service`; Phase 5 used `service` with `--profile .taste-skill/chrome-gate`. `.taste-skill/` is git-ignored as a whole (it already holds one waiver from Phase 5), so waivers are recorded in `docs/polish-audit.md`, not committed.
- **Found:** the `compose.yaml` Setup line has grown since Phase 1 (contact and Turnstile variables); Task 8.4 keeps them.
- **Not run:** `scripts/image-smoke.sh` with the Task 8.2 additions, the runbook commands of Task 8.4 Step 3, the taste gate and the `impeccable` audit.

## Checked (spike, 2026-12-15, `/tmp/v5spike/p8`, a copy of the spike app)

- `@libsql/client` `createClient({ url: "file:<path>" }).execute({ sql: "VACUUM INTO ?", args: [path] })` works from a **second** connection while the first stays open, in the default rollback-journal mode and in WAL (the snapshot reads `journal_mode = delete`, i.e. it is a plain single file). The target path may contain an apostrophe (bound parameter). A second `VACUUM INTO` to an existing file fails with `SQLITE_ERROR: output file already exists`, which is why the script writes into a partial folder.
- Concurrency: with a WAL database of about 100 MB and the script running as a child process, three `INSERT`s and one `batch` from the app connection succeeded within about 1 ms each during the backup (`write ok ms 1`, `batch ok`); a `timeout: 10_000` on the backup connection covers short lock waits. (Superseded 2026-12-18: true in WAL only; the app runs in rollback-journal mode, hence Task 8.0.)
- `import.meta.main` is `true` when the script is the entry point and the module can be imported by Vitest without running (Node 24).
- The Vitest file below: 9 tests pass (`vitest run test/scripts/backup.test.ts`); `biome check --write scripts test/scripts` is clean; the script is not flagged by `astro check` (the spike tree had unrelated stale errors elsewhere).
- Docker: in an image whose `/data` and `/backups` are created and `chown`ed to 65532, a **fresh named volume mounted at `/backups` is owned by 65532 and writable**; a fresh named volume mounted at a path the image does not contain (`/other`) is root-owned and `touch` fails with `Permission denied`.
- **Not run in the spike:** the real Dockerfile/compose of Phases 1–2 (not on this planning branch), so `scripts/image-smoke.sh` additions, `scripts/restore-drill.sh`, and every command in `docs/operations.md` are executed for the first time in Tasks 8.2–8.4 on the executing machine. Task 8.3 Step 2 says what to do if the drill fails.

---

### Task 8.0: The app waits for database locks instead of failing (L1)

**Files:**

- Modify: `src/lib/server/db/client.ts`
- Create: `test/db/client.test.ts`

**Interfaces:**

- Consumes: `createDb(url)` (Phase 2), `tags` from `src/lib/server/db/schema.ts`.
- Produces: `createDb` connections wait up to 5 s for a lock held by another process (the backup script, a one-off `docker compose run`) instead of failing with `SQLITE_BUSY`. Signature unchanged.

- [ ] **Step 1: Write `test/db/client.test.ts`.** A child process holds a read transaction (what `VACUUM INTO` does for the length of a backup) while the app inserts.

<!-- prettier-ignore -->
```ts
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { expect, test } from "vitest";
import { createDb } from "../../src/lib/server/db/client";
import { tags } from "../../src/lib/server/db/schema";

// Runs in a second process, as the backup script does: hold a read lock for half a second.
const READER = `import { createClient } from "@libsql/client";
const c = createClient({ url: "file:" + process.argv[1] });
const tx = await c.transaction("read");
await tx.execute("select count(*) from tags");
console.log("reading");
await new Promise((r) => setTimeout(r, 500));
await tx.commit();
c.close();`;

test("a write waits for another process's read instead of failing with SQLITE_BUSY", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "portfolio-busy-")), "portfolio.db");
  const setup = createClient({ url: `file:${file}` });
  await setup.execute(
    "create table tags (id integer primary key autoincrement, created_at integer not null)",
  );
  setup.close();
  const reader = spawn(process.execPath, ["--input-type=module", "-e", READER, file]);
  const exited = new Promise((resolve) => reader.on("exit", resolve));
  await new Promise<void>((resolve) =>
    reader.stdout.on("data", (d) => String(d).includes("reading") && resolve()),
  );
  const db = createDb(`file:${file}`);
  await expect(db.insert(tags).values({ createdAt: new Date() })).resolves.toBeDefined();
  await exited;
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/db/client.test.ts`
Expected: FAIL, `LibsqlError: SQLITE_BUSY: database is locked`.

- [ ] **Step 3: Add the timeout in `src/lib/server/db/client.ts`.**

```ts
/** Busy timeout: wait for a lock another process holds (a backup's VACUUM INTO) instead of failing. */
const LOCK_WAIT_MS = 5_000;

export function createDb(url: string): Db {
  return drizzle(createClient({ url, timeout: LOCK_WAIT_MS }), {
    casing: "snake_case",
    schema,
  });
}
```

- [ ] **Step 4: Run to verify GREEN, then gate.**

Run: `pnpm vitest run test/db/client.test.ts` → `Tests 1 passed (1)`.
Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/db/client.ts test/db/client.test.ts
git commit -m "fix(db): wait for a lock instead of failing while a backup reads"
```

---

### Task 8.1: Backup script with rotation, restore and tests (L1, L2, L3)

**Files:**

- Create: `scripts/backup.mjs`, `test/scripts/backup.test.ts`

**Interfaces:**

- Consumes: `@libsql/client` `createClient`; `DATA_DIR` layout `portfolio.db` + `uploads/` (Phase 2).
- Produces (all exported from `scripts/backup.mjs`): `DB_FILE`, `UPLOADS_DIR`, `DEFAULT_KEEP` (7), `PARTIAL_PREFIX` (`".partial-"`), `snapshotName(now: Date): string`, `parseSnapshotName(name: string): Date | null`, `backupsToDelete(names: string[], keep: number): string[]`, `runBackup({ dataDir, backupDir, now?, keep? }): Promise<{ name, path, removed }>`, `listSnapshots(backupDir): { name, dbBytes, uploads }[]`, `runRestore({ dataDir, backupDir, name, now? }): Promise<{ name, movedAside }>`. CLI: `node scripts/backup.mjs [create | list | restore <name>]` with env `DATA_DIR` (default `./data`), `BACKUP_DIR` (required), `BACKUP_KEEP` (default 7). Exit code 1 and a `backup: <message>` line on stderr for any failure.

- [ ] **Step 1: Write `test/scripts/backup.test.ts`.** Vitest includes `test/**/*.test.ts` already (Phase 1). The tests use real temp directories and a real libsql file database held open (WAL) by a second connection, as the running app would.

<!-- prettier-ignore -->
```ts
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { describe, expect, test } from "vitest";
import {
  backupsToDelete,
  listSnapshots,
  parseSnapshotName,
  runBackup,
  runRestore,
  snapshotName,
} from "../../scripts/backup.mjs";

const nightly = (day: number) => `2026-12-${String(day).padStart(2, "0")}T031500Z`;
const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, "0")}T03:15:00Z`);

describe("snapshot names", () => {
  test("snapshot names are sortable UTC stamps and parse back", () => {
    expect(snapshotName(new Date("2026-12-14T03:15:09.123Z"))).toBe("2026-12-14T031509Z");
    expect(parseSnapshotName("2026-12-14T031509Z")?.toISOString()).toBe("2026-12-14T03:15:09.000Z");
    for (const bad of [
      "2026-13-40T031509Z",
      "2026-12-14T03:15:09Z",
      "../etc",
      ".partial-2026-12-14T031509Z",
      "notes.txt",
    ]) {
      expect(parseSnapshotName(bad)).toBeNull();
    }
  });
});

describe("backupsToDelete", () => {
  test("rotation keeps the newest snapshot of each of the seven latest days", () => {
    const names = [...Array.from({ length: 9 }, (_, i) => nightly(10 + i)), "2026-12-18T120000Z"];
    expect(backupsToDelete(names, 7).sort()).toEqual([nightly(10), nightly(11), nightly(18)]);
  });

  test("rotation ignores foreign names and clears leftover partial snapshots", () => {
    const names = [nightly(14), ".partial-2026-12-15T031500Z", "notes.txt", "lost+found"];
    expect(backupsToDelete(names, 7)).toEqual([".partial-2026-12-15T031500Z"]);
  });

  test("rotation rejects a keep count below one", () => {
    expect(() => backupsToDelete([nightly(14)], 0)).toThrow("at least 1");
    expect(() => backupsToDelete([nightly(14)], Number.NaN)).toThrow("at least 1");
  });
});

async function liveData() {
  const root = await mkdtemp(join(tmpdir(), "portfolio-backup-"));
  const dataDir = join(root, "data");
  mkdirSync(join(dataDir, "uploads"), { recursive: true });
  writeFileSync(join(dataDir, "uploads", "a.png"), "png bytes");
  const app = createClient({ url: `file:${join(dataDir, "portfolio.db")}` });
  await app.execute("PRAGMA journal_mode = WAL");
  await app.execute("CREATE TABLE notes (body TEXT)");
  await app.execute("INSERT INTO notes VALUES ('one')");
  return { dataDir, backupDir: join(root, "backups"), app };
}

async function count(dbFile: string): Promise<number> {
  const client = createClient({ url: `file:${dbFile}` });
  try {
    return Number((await client.execute("SELECT count(*) AS n FROM notes")).rows[0].n);
  } finally {
    client.close();
  }
}

describe("runBackup and runRestore", () => {
  test("backup snapshots a live WAL database and its uploads", async () => {
    const { dataDir, backupDir, app } = await liveData();
    const result = await runBackup({ dataDir, backupDir, now: at(14) });
    await app.execute("INSERT INTO notes VALUES ('two')");
    expect(result).toEqual({ name: nightly(14), path: join(backupDir, nightly(14)), removed: [] });
    expect(await count(join(result.path, "portfolio.db"))).toBe(1);
    expect(readFileSync(join(result.path, "uploads", "a.png"), "utf8")).toBe("png bytes");
    expect(listSnapshots(backupDir)).toEqual([
      { name: nightly(14), dbBytes: expect.any(Number), uploads: 1 },
    ]);
  });

  test("nine nightly backups leave seven snapshots", async () => {
    const { dataDir, backupDir } = await liveData();
    for (let day = 10; day <= 18; day++) await runBackup({ dataDir, backupDir, now: at(day) });
    expect(readdirSync(backupDir).sort()).toEqual(
      Array.from({ length: 7 }, (_, i) => nightly(12 + i)),
    );
  });

  test("a failed backup leaves no snapshot and removes nothing", async () => {
    const { dataDir, backupDir, app } = await liveData();
    for (let day = 10; day <= 16; day++) await runBackup({ dataDir, backupDir, now: at(day) });
    app.close();
    // A WAL file can hold page 1, so drop it before damaging the main file.
    for (const f of ["portfolio.db-wal", "portfolio.db-shm"])
      rmSync(join(dataDir, f), { force: true });
    writeFileSync(join(dataDir, "portfolio.db"), "not a database ".repeat(100));
    await expect(runBackup({ dataDir, backupDir, now: at(17) })).rejects.toThrow();
    expect(readdirSync(backupDir).sort()).toEqual(
      Array.from({ length: 7 }, (_, i) => nightly(10 + i)),
    );
  });

  test("restore moves the current data aside and brings the snapshot back", async () => {
    const { dataDir, backupDir, app } = await liveData();
    await runBackup({ dataDir, backupDir, now: at(14) });
    await app.execute("INSERT INTO notes VALUES ('two')");
    writeFileSync(join(dataDir, "uploads", "b.png"), "later");
    app.close();
    const result = await runRestore({ dataDir, backupDir, name: nightly(14), now: at(15) });
    const aside = join(dataDir, "pre-restore-2026-12-15T031500Z");
    expect(result).toEqual({ name: nightly(14), movedAside: aside });
    expect(await count(join(dataDir, "portfolio.db"))).toBe(1);
    expect(await count(join(aside, "portfolio.db"))).toBe(2);
    expect(readdirSync(join(dataDir, "uploads"))).toEqual(["a.png"]);
    expect(existsSync(join(aside, "uploads", "b.png"))).toBe(true);
  });

  test("restore refuses a name that is not a snapshot", async () => {
    const { dataDir, backupDir } = await liveData();
    await expect(runRestore({ dataDir, backupDir, name: "../data" })).rejects.toThrow(
      "not a snapshot name",
    );
    await expect(runRestore({ dataDir, backupDir, name: nightly(1) })).rejects.toThrow(
      "no snapshot database",
    );
    expect(await count(join(dataDir, "portfolio.db"))).toBe(1);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/scripts/backup.test.ts`
Expected: FAIL, `Failed to resolve import "../../scripts/backup.mjs"` (the script does not exist yet).

- [ ] **Step 3: Write `scripts/backup.mjs`.**

<!-- prettier-ignore -->
```js
// Online backup and restore of DATA_DIR (portfolio.db + uploads/), run on the
// home box (see docs/operations.md):
//   docker compose exec -T app node scripts/backup.mjs           snapshot + rotate
//   docker compose exec -T app node scripts/backup.mjs list      snapshots, newest first
//   docker compose run --rm --no-deps app node scripts/backup.mjs restore <name>   (app stopped)
// Env: DATA_DIR (default ./data), BACKUP_DIR (required), BACKUP_KEEP (default 7).
// Plain ESM JavaScript so the runtime image needs no TypeScript tooling.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";

export const DB_FILE = "portfolio.db";
export const UPLOADS_DIR = "uploads";
export const DEFAULT_KEEP = 7;
export const PARTIAL_PREFIX = ".partial-";
const NAME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

/**
 * UTC, sortable, no colons: 2026-12-14T03:15:09.123Z → "2026-12-14T031509Z".
 * @param {Date} now
 * @returns {string}
 */
export function snapshotName(now) {
  return now
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replaceAll(":", "");
}

/**
 * The snapshot's UTC time, or null when `name` is not a valid snapshot name.
 * @param {string} name
 * @returns {Date | null}
 */
export function parseSnapshotName(name) {
  const m = NAME.exec(name);
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  return snapshotName(date) === name ? date : null;
}

/**
 * Names to delete from BACKUP_DIR: every snapshot except the newest one of each of the `keep`
 * most recent UTC days that have one, plus every leftover partial. Other names are never listed.
 * @param {string[]} names entries of BACKUP_DIR
 * @param {number} keep
 * @returns {string[]}
 */
export function backupsToDelete(names, keep) {
  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error(`keep must be a whole number of days, at least 1 (got ${keep})`);
  }
  const snapshots = names
    .filter((n) => parseSnapshotName(n) !== null)
    .sort()
    .reverse();
  const days = new Set();
  const remove = [];
  for (const name of snapshots) {
    const day = name.slice(0, 10);
    if (!days.has(day) && days.size < keep) days.add(day);
    else remove.push(name);
  }
  for (const name of names) if (name.startsWith(PARTIAL_PREFIX)) remove.push(name);
  return remove;
}

/** @param {string} dbPath */
async function integrityCheck(dbPath) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    const result = await client.execute("PRAGMA integrity_check");
    return String(result.rows[0]?.integrity_check ?? "no result");
  } finally {
    client.close();
  }
}

/**
 * Snapshot DATA_DIR into BACKUP_DIR/<name>/ (portfolio.db via VACUUM INTO, uploads/ copied,
 * manifest.json), then rotate. Works while the app is running.
 * @param {{ dataDir: string; backupDir: string; now?: Date; keep?: number }} options
 * @returns {Promise<{ name: string; path: string; removed: string[] }>}
 */
export async function runBackup({ dataDir, backupDir, now = new Date(), keep = DEFAULT_KEEP }) {
  const dbPath = resolve(dataDir, DB_FILE);
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  const root = resolve(backupDir);
  mkdirSync(root, { recursive: true });
  const name = snapshotName(now);
  const target = join(root, name);
  if (existsSync(target)) throw new Error(`snapshot ${name} already exists`);
  const partial = join(root, PARTIAL_PREFIX + name);
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial);
  try {
    // timeout: wait for a moment of lock contention instead of failing at once.
    const source = createClient({ url: `file:${dbPath}`, timeout: 10_000 });
    try {
      await source.execute({ sql: "VACUUM INTO ?", args: [join(partial, DB_FILE)] });
    } finally {
      source.close();
    }
    const check = await integrityCheck(join(partial, DB_FILE));
    if (check !== "ok") throw new Error(`snapshot integrity_check: ${check}`);
    // After the database: every file the snapshot references already exists (keys are immutable).
    const uploads = resolve(dataDir, UPLOADS_DIR);
    const uploadsCopy = join(partial, UPLOADS_DIR);
    if (existsSync(uploads)) cpSync(uploads, uploadsCopy, { recursive: true });
    else mkdirSync(uploadsCopy);
    const manifest = {
      name,
      createdAt: now.toISOString(),
      dbBytes: statSync(join(partial, DB_FILE)).size,
      uploads: readdirSync(uploadsCopy).length,
    };
    writeFileSync(join(partial, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { recursive: true, force: true });
    throw error;
  }
  const remove = backupsToDelete(readdirSync(root), keep);
  for (const old of remove) rmSync(join(root, old), { recursive: true, force: true });
  return { name, path: target, removed: remove };
}

/**
 * @param {string} backupDir
 * @returns {{ name: string; dbBytes: number | null; uploads: number | null }[]} newest first
 */
export function listSnapshots(backupDir) {
  const root = resolve(backupDir);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((n) => parseSnapshotName(n) !== null)
    .sort()
    .reverse()
    .map((name) => {
      const file = join(root, name, "manifest.json");
      const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
      return { name, dbBytes: manifest?.dbBytes ?? null, uploads: manifest?.uploads ?? null };
    });
}

/**
 * Replace DATA_DIR's database and uploads with a snapshot. The app must be stopped.
 * The current files are moved to DATA_DIR/pre-restore-<stamp>/, never deleted.
 * @param {{ dataDir: string; backupDir: string; name: string; now?: Date }} options
 * @returns {Promise<{ name: string; movedAside: string | null }>}
 */
export async function runRestore({ dataDir, backupDir, name, now = new Date() }) {
  if (parseSnapshotName(name) === null) throw new Error(`not a snapshot name: ${name}`);
  const snapshot = join(resolve(backupDir), name);
  const snapshotDb = join(snapshot, DB_FILE);
  if (!existsSync(snapshotDb)) throw new Error(`no snapshot database at ${snapshotDb}`);
  const check = await integrityCheck(snapshotDb);
  if (check !== "ok") throw new Error(`snapshot integrity_check: ${check}`);
  const data = resolve(dataDir);
  mkdirSync(data, { recursive: true });
  const current = [
    DB_FILE,
    `${DB_FILE}-wal`,
    `${DB_FILE}-shm`,
    `${DB_FILE}-journal`,
    UPLOADS_DIR,
  ].filter((f) => existsSync(join(data, f)));
  let movedAside = null;
  if (current.length > 0) {
    movedAside = join(data, `pre-restore-${snapshotName(now)}`);
    mkdirSync(movedAside);
    for (const f of current) renameSync(join(data, f), join(movedAside, f));
  }
  cpSync(snapshotDb, join(data, DB_FILE));
  const snapshotUploads = join(snapshot, UPLOADS_DIR);
  if (existsSync(snapshotUploads)) {
    cpSync(snapshotUploads, join(data, UPLOADS_DIR), { recursive: true });
  } else {
    mkdirSync(join(data, UPLOADS_DIR));
  }
  return { name, movedAside };
}

/** @param {string[]} argv */
async function main(argv) {
  const dataDir = process.env.DATA_DIR || "./data";
  const backupDir = process.env.BACKUP_DIR;
  if (!backupDir) throw new Error("BACKUP_DIR is not set");
  const keep = Number(process.env.BACKUP_KEEP || DEFAULT_KEEP);
  const [command = "create", name] = argv;
  if (command === "create") {
    const r = await runBackup({ dataDir, backupDir, keep });
    const removed = r.removed.length > 0 ? r.removed.join(", ") : "nothing";
    console.log(`backup: ${r.name} written; removed ${removed}`);
  } else if (command === "list") {
    for (const s of listSnapshots(backupDir)) {
      console.log(`${s.name}  db ${s.dbBytes ?? "?"} bytes  ${s.uploads ?? "?"} uploads`);
    }
  } else if (command === "restore" && name) {
    const r = await runRestore({ dataDir, backupDir, name });
    const before = r.movedAside ? `moved to ${r.movedAside}` : "was empty";
    console.log(`backup: restored ${r.name}; previous data ${before}`);
  } else {
    throw new Error("usage: node scripts/backup.mjs [create | list | restore <name>]");
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(`backup: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm vitest run test/scripts/backup.test.ts`
Expected: `Tests 9 passed (9)`.

- [ ] **Step 5: Try the CLI by hand against a throwaway folder.**

Run:

```bash
rm -rf tmp/backup-try && mkdir -p tmp/backup-try/data/uploads
DATA_DIR=tmp/backup-try/data node scripts/migrate.mjs
DATA_DIR=tmp/backup-try/data BACKUP_DIR=tmp/backup-try/backups node scripts/backup.mjs
DATA_DIR=tmp/backup-try/data BACKUP_DIR=tmp/backup-try/backups node scripts/backup.mjs list
```

Expected: `migrate: … is up to date`, then `backup: 2026-…Z written; removed nothing`, then one `list` line `2026-…Z  db <n> bytes  0 uploads`. A second `create` within the same second prints `backup: snapshot … already exists` and exits 1 (`echo $?`); that is intended. Remove `tmp/backup-try` afterwards (`tmp/` is git-ignored).

- [ ] **Step 6: Gate.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: `EXIT=0`. (`pnpm format` reformats the new files if Biome wants different wrapping; commit the result.)

- [ ] **Step 7: Commit.**

```bash
git add scripts/backup.mjs test/scripts/backup.test.ts
git commit -m "feat(ops): online backup with rotation and restore"
```

---

### Task 8.2: `/backups` mount, image, compose and smoke

**Files:**

- Modify: `Dockerfile`, `compose.yaml`, `.env.example`, `scripts/image-smoke.sh`

**Interfaces:**

- Consumes: Phase 1/2 `Dockerfile` runtime stage, `compose.yaml`, `scripts/image-smoke.sh` (`$name`, `$image`, `fail`, `cleanup`, `$data_volume`).
- Produces: image with `/backups` (uid 65532), `scripts/backup.mjs`, `ENV BACKUP_DIR=/backups`; compose volume `${HOST_BACKUP_DIR:-portfolio-backups}:/backups` (fixed volume name `portfolio-backups`), `BACKUP_KEEP` passthrough; smoke proves a backup can be made and listed inside the image.

- [ ] **Step 1: Edit the `Dockerfile` runtime stage.** Three changes.

(a) Where the stage creates the user and `/data`, create and chown `/backups` too:

```dockerfile
 && mkdir -p /data /backups && chown app:app /data /backups
```

(b) After Phase 2's `COPY scripts/migrate.mjs scripts/migrate.mjs` line add:

```dockerfile
# Online backup and restore, run with `docker compose exec` (docs/operations.md).
COPY scripts/backup.mjs scripts/backup.mjs
```

(c) Extend the `ENV` line:

```dockerfile
ENV NODE_ENV=production DATA_DIR=/data BACKUP_DIR=/backups PORT=4321 HOST=0.0.0.0
```

- [ ] **Step 2: Edit `compose.yaml`.** Under `services.app.environment` add after `SITE_URL`:

```yaml
BACKUP_KEEP: "${BACKUP_KEEP:-7}"
```

Under `services.app.volumes` add after the data line:

```yaml
# Backups live outside /data so they survive a lost data volume. Point
# HOST_BACKUP_DIR at a folder on a second disk (docs/operations.md).
- ${HOST_BACKUP_DIR:-portfolio-backups}:/backups
```

Under the top-level `volumes:` add:

```yaml
portfolio-backups:
  name: portfolio-backups
```

Append to `.env.example`:

```bash
# Backups (docs/operations.md). Default: the portfolio-backups volume, which is
# on the same disk as the data. Use a folder on a second disk; it must be
# writable by APP_UID:APP_GID (65532 by default).
# HOST_BACKUP_DIR=/mnt/disk2/portfolio-backups
# Days of snapshots to keep.
# BACKUP_KEEP=7
```

- [ ] **Step 3: Extend `scripts/image-smoke.sh`.** Add `backup_volume="portfolio-smoke-backups-$$"` next to `data_volume`, `docker volume rm -f "$data_volume" "$backup_volume"` in `cleanup`, `-v "$backup_volume":/backups \` in the `docker run` (next to the data volume), and after the migrations check from Phase 2 add:

```bash
docker exec "$name" node scripts/backup.mjs >/dev/null || fail "backup failed inside the image"
[ "$(docker exec "$name" node scripts/backup.mjs list | wc -l | tr -d ' ')" = 1 ] \
  || fail "backup list did not show exactly one snapshot"
```

and add `backup ok` to the final `image-smoke: OK (…)` line.

- [ ] **Step 4: Verify.**

Run: `docker compose config -q; echo EXIT=$?` → `EXIT=0`.
Run: `HOST_BACKUP_DIR=/tmp/pb docker compose config | grep -n 'backups'` → shows `source: /tmp/pb` and `target: /backups`; without the variable it shows the `portfolio-backups` volume.
Run: `bash scripts/image-smoke.sh; echo EXIT=$?` → last line `image-smoke: OK (…, backup ok)` and `EXIT=0`. If it fails with `backup failed inside the image` and the log says `EACCES` on `/backups`, the `chown` in Step 1(a) is missing (a root-owned volume).

- [ ] **Step 5: Gate and commit.**

Run: `pnpm check; echo EXIT=$?` → `EXIT=0`.

```bash
git add Dockerfile compose.yaml .env.example scripts/image-smoke.sh
git commit -m "feat(ops): backups volume and backup script in the image"
```

---

### Task 8.3: Restore drill script (L3)

**Files:**

- Create: `scripts/restore-drill.sh`

**Interfaces:**

- Consumes: the image from Task 8.2 (`node scripts/migrate.mjs && exec node dist/server/entry.mjs` as its CMD under tini, `/healthz`, `scripts/backup.mjs`), the `tags` table (Phase 2; only `created_at` is required).
- Produces: `bash scripts/restore-drill.sh [image]` → last line `restore-drill: OK (…)`, exit 0; throwaway volumes and container removed on exit.

- [ ] **Step 1: Write `scripts/restore-drill.sh`.** It never publishes a port (it asks the container itself with `fetch`), and touches no real volume.

<!-- prettier-ignore -->
```bash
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
```

Then `chmod +x scripts/restore-drill.sh`.

- [ ] **Step 2: Run the drill.**

Run: `bash scripts/restore-drill.sh; echo EXIT=$?`
Expected: last line `restore-drill: OK (portfolio:drill, snapshot 2026-…Z restored, 2 tags -> 1, later data kept in pre-restore-…)`, `EXIT=0`. If it fails, read the printed container log, fix the script or the image, and rerun (this is the first time these commands run together; budget three attempts, and record any change to Task 8.1/8.2 files in the commit message). Typical failures: `tags` has more required columns than `created_at` (check `drizzle/*.sql` and add them to the `insert`), or `docker exec … sh -c` writes denied because the volume is root-owned (Task 8.2 Step 1a).

- [ ] **Step 3: Gate and commit.**

Run: `pnpm check; echo EXIT=$?` → `EXIT=0`.

```bash
git add scripts/restore-drill.sh
git commit -m "feat(ops): restore drill on throwaway volumes"
```

---

### Task 8.4: Operations runbook and compose header

**Files:**

- Create: `docs/operations.md`
- Modify: `compose.yaml` (header comment only)

**Interfaces:**

- Consumes: everything from Tasks 8.1–8.3 plus Phase 1–7 commands (`.env`, `docker compose`, `pnpm admin:hash`, `/healthz`, the Phase 3 note on rotating the password, Phase 7 `CONTACT_TO`).
- Produces: the runbook the owner follows on the box and the release checklist (spec §14).

- [ ] **Step 1: Write `docs/operations.md`.** The text below is the file. Commands are the ones exercised in Tasks 8.2–8.3 or in earlier phases' owner checks; paths assume the repo is cloned at `/srv/portfolio`.

<!-- prettier-ignore -->
````markdown
# Operations (home box, LAN only)

The site is one container (`portfolio`) from `compose.yaml`. Data: `/data` (`portfolio.db` and `uploads/`), the volume `portfolio-data` or the folder `HOST_DATA_DIR`. Backups: `/backups`, the volume `portfolio-backups` or the folder `HOST_BACKUP_DIR`. The image runs as uid/gid 65532 unless `APP_UID`/`APP_GID` say otherwise.

Everything below runs in the repository folder on the box, e.g. `cd /srv/portfolio`.

## First install

1. Install Docker Engine with the Compose plugin; `git clone` the repository.
2. `cp .env.example .env` and set at least:
   - `SITE_URL` – the address you type in the browser, e.g. `http://192.168.1.20:4321` (used for canonical links, the sitemap and email links).
   - `PORT_BIND` – the box's LAN address and port, e.g. `192.168.1.20:4321`, so the port is not published on other interfaces. `4321` alone publishes on every interface.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` (next step).
   - `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO` for contact email (see "Contact email"). Without `CONTACT_TO` messages are saved and show as failed in the inbox; with `CONTACT_TO` but without the Resend pair they are only logged (`mail to …`) and nothing is sent.
   - Optional: `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (both, or the contact form shows no check).
   - On Linux, `APP_UID` and `APP_GID` (`id -u`, `id -g`) only when `HOST_DATA_DIR` or `HOST_BACKUP_DIR` are folders you own.
   - `HOST_BACKUP_DIR` – a folder on a **second disk**, e.g. `/mnt/disk2/portfolio-backups`. Create it and give the container's user write access: `sudo mkdir -p /mnt/disk2/portfolio-backups && sudo chown 65532:65532 /mnt/disk2/portfolio-backups` (use your `APP_UID:APP_GID` instead of 65532 when you set them). Leaving it unset keeps backups in a volume on the same disk, which does not survive a disk failure.
3. Make the admin password hash. The running image has no TypeScript tooling, so use a one-off container built from the build stage:

   ```bash
   docker build --target build -t portfolio-tools .
   docker run --rm -it portfolio-tools pnpm admin:hash
   ```

   (or `pnpm install && pnpm admin:hash` with Node 24 on the box). It asks for the password twice without echo (at least 12 characters) and prints `pbkdf2_sha256:…`. Paste that into `.env` as `ADMIN_PASSWORD_HASH=…` unquoted; it contains no `$`, so Compose leaves it alone.
4. `docker compose up -d --build`, then `docker compose ps` until `STATUS` shows `healthy` (about 30 s).
5. From a phone on the same Wi-Fi open `SITE_URL`: `/` goes to your language, `/admin` asks for the login.

## Deploy an update

```bash
git pull && docker compose up -d --build
docker compose ps                      # healthy
docker compose logs app | grep migrate # "… is up to date" (migrations run on every start)
```

Data and backups are in volumes or host folders and survive the rebuild. Roll back by checking out the previous commit and running the same `up` command; a migration that already ran is not undone, so restore a backup taken before the deploy if the schema changed.

## Health and logs

```bash
docker compose ps                                   # healthy / unhealthy
curl -s -o /dev/null -w '%{http_code}\n' "$SITE_URL/healthz"   # 200 (503: database not ready)
docker compose logs -f --tail 100 app
docker compose restart app
```

## Backups

`scripts/backup.mjs` copies `portfolio.db` with SQLite's `VACUUM INTO` (consistent while the site is serving) and `uploads/` into `/backups/<UTC stamp>/` (for example `2026-12-14T031509Z`), checks the copy, then deletes older snapshots so that the newest snapshot of each of the 7 latest days remains (`BACKUP_KEEP` changes 7).

Take one now:

```bash
docker compose exec -T app node scripts/backup.mjs
docker compose exec -T app node scripts/backup.mjs list
```

Nightly at 03:15 from the host's cron (`crontab -e`, as a user in the `docker` group):

```cron
15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/backup.mjs >> /var/log/portfolio-backup.log 2>&1
```

(`-T` is required: cron has no terminal.) Check it the morning after: `tail -3 /var/log/portfolio-backup.log` ends with `backup: <stamp> written; removed …` and `list` shows the new stamp. A failed run prints `backup: <reason>` and exits 1; older snapshots stay.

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

## Contact email (Resend) check

1. In `.env`: `RESEND_API_KEY`, `MAIL_FROM` (a sender on a domain verified in Resend, e.g. `Portfolio <portfolio@your-domain>`), `CONTACT_TO` (your inbox). `docker compose up -d`.
2. Send a message from `$SITE_URL/en/contact` with your own address as the sender.
3. It arrives at `CONTACT_TO`, and the message in `/admin/messages` shows `delivered`. If it shows `failed`, the error line there names the cause (`CONTACT_TO is not set`, a Resend HTTP error such as 403 for an unverified domain, a timeout). Fix `.env`, `docker compose up -d`, and use **Retry** on the message.
4. `docker compose logs app | grep 'mail to'` shows lines only when Resend is **not** configured (the console mailer): that means nothing was sent.

## Troubleshooting

- **A form returns 403** (contact, login, admin save). Astro rejects the POST because the browser did not send `Sec-Fetch-Site: same-origin` (or `Origin` does not match). Every current browser sends it, so the usual causes are `curl` or a script (add `-H 'Sec-Fetch-Site: same-origin'`) and a proxy that strips the header. The app does not use `Host`/`X-Forwarded-*`, so a LAN IP, a hostname or a reverse proxy all work for browsers. Do not add a custom origin check.
- **`healthy` never appears / `/healthz` is 503.** `docker compose logs app`. `EACCES` or `SQLITE_CANTOPEN` on `/data`: the data folder is not writable by the container's user. Named volume: it was created by an older image or by hand as root; fix once with `docker run --rm -v portfolio-data:/data alpine chown -R 65532:65532 /data`. Bind folder: `sudo chown -R "$APP_UID:$APP_GID" "$HOST_DATA_DIR"` with the same ids as in `.env` (`APP_UID`/`APP_GID` default to 65532).
- **Backup fails with `EACCES` or `ENOENT` on `/backups`.** Same cause for the backups mount: `docker run --rm -v portfolio-backups:/backups alpine chown 65532:65532 /backups`, or `sudo chown` the `HOST_BACKUP_DIR` folder.
- **`backup: snapshot … already exists`.** Two backups in the same second; run once more.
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
````

- [ ] **Step 2: Update the `compose.yaml` header.** Replace the `# Backup:` paragraph (and the setup line) so it matches reality:

```yaml
# Setup:   cp .env.example .env   (SITE_URL, PORT_BIND, HOST_DATA_DIR, HOST_BACKUP_DIR on a second
#          disk, APP_UID/APP_GID, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, CONTACT_TO, RESEND_API_KEY,
#          MAIL_FROM, TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY; docs/operations.md)
# Run:     docker compose up -d --build
# Deploy:  git pull && docker compose up -d --build
# Health:  docker compose ps   (STATUS shows healthy / unhealthy)
#
# Data:    /data holds portfolio.db and uploads/. By default it is the named
#          volume portfolio-data; set HOST_DATA_DIR in .env to bind a host
#          folder instead.
# Backup:  /backups (volume portfolio-backups, or HOST_BACKUP_DIR). Nightly from
#          the host's cron:
#            15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/backup.mjs
#          Restore (app stopped): docker compose run --rm --no-deps app node scripts/backup.mjs restore <name>
#          Full runbook: docs/operations.md
```

Keep every other header line (single process per `portfolio.db`, the uid/gid paragraph).

- [ ] **Step 3: Verify the documented commands that this phase can run now.**

Run: `docker compose config -q; echo EXIT=$?` → `EXIT=0`.
Run: `docker compose up -d --build && sleep 40 && docker compose ps` → `healthy`. On the dev machine this recreates the owner's running `portfolio` container (bound to `./data` via `HOST_DATA_DIR`) with the new image; that is intended, its data stays. Backups then land in the `portfolio-backups` volume unless `.env` sets `HOST_BACKUP_DIR`.
Run: `docker compose exec -T app node scripts/backup.mjs && docker compose exec -T app node scripts/backup.mjs list` → one `written` line, one list line. (On the macOS dev machine, use `PORT_BIND=127.0.0.1:4321`; `docker compose down` afterwards, volumes stay.)
Run: `docker run --rm -it portfolio-tools pnpm admin:hash` after `docker build --target build -t portfolio-tools .` → prompts twice, prints `pbkdf2_sha256:100000:…`.
If any documented command behaves differently from the runbook, change the runbook to what actually happens.

- [ ] **Step 4: Prettier and commit.**

Run: `npx --yes prettier@3 --check docs/operations.md; echo EXIT=$?` → `EXIT=0` (run `--write` first if not).

```bash
git add docs/operations.md compose.yaml
git commit -m "docs(ops): operations runbook, backup cron and release checklist"
```

---

### Task 8.5: Presentation checks as e2e (320 px, zoom, keyboard, theme flash, reduced motion)

**Files:**

- Create: `e2e/release-polish.spec.ts`

**Interfaces:**

- Consumes: `login`, `resetAuthState` from `e2e/fixtures.ts` (Phase 3); public routes and admin pages from Phases 4–7; theme script with `localStorage.theme` and `<html data-theme>` (Phase 5); Playwright config of Phase 1/3 (`baseURL`, one worker).
- Produces: five named tests. Failures here are the audit's first findings; fix them in separate `fix(...)` commits (Step 4).

- [ ] **Step 1: Write `e2e/release-polish.spec.ts`.**

<!-- prettier-ignore -->
```ts
import { expect, type Page, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

const PUBLIC_PATHS = [
  "/en",
  "/fr",
  "/vi",
  "/en/projects",
  "/en/blog",
  "/en/about",
  "/en/resume",
  "/en/contact",
];
const ADMIN_PATHS = [
  "/admin",
  "/admin/profile",
  "/admin/experience",
  "/admin/skills",
  "/admin/resume",
  "/admin/tags",
  "/admin/projects",
  "/admin/posts",
  "/admin/messages",
];
const VIEWPORTS = [
  { label: "a 320 px phone", width: 320, height: 640 },
  { label: "200% zoom on a 1280 px desktop", width: 640, height: 400 },
  { label: "400% zoom (reflow)", width: 320, height: 256 },
];

/** Pixels the page is wider than the window; anything above 0 scrolls sideways. */
function overflowX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

for (const viewport of VIEWPORTS) {
  test(`public pages do not scroll sideways at ${viewport.label}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const path of PUBLIC_PATHS) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(await overflowX(page), path).toBeLessThanOrEqual(0);
    }
  });

  test(`admin pages do not scroll sideways at ${viewport.label}`, async ({ page }) => {
    await resetAuthState();
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await login(page);
    for (const path of ADMIN_PATHS) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(await overflowX(page), path).toBeLessThanOrEqual(0);
    }
  });
}

/** Tabs through the page; every focused control must show a focus ring. */
async function expectVisibleFocus(page: Page, path: string, maxStops: number) {
  await page.goto(path);
  let stops = 0;
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
      const shadow = style.boxShadow !== "none";
      return {
        label: `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`,
        ring: outline || shadow,
      };
    });
    if (!focused) break;
    stops++;
    expect(focused.ring, `${path}: ${focused.label} has no visible focus ring`).toBe(true);
  }
  // /admin/login has exactly three stops (email, password, Sign in).
  expect(stops, `${path}: fewer than three focusable controls`).toBeGreaterThanOrEqual(3);
}

test("keyboard focus is visible on public pages and the login form", async ({ page }) => {
  await expectVisibleFocus(page, "/en", 30);
  await expectVisibleFocus(page, "/en/contact", 30);
  await expectVisibleFocus(page, "/admin/login", 6);
});

test("keyboard focus is visible on the admin dashboard and a form page", async ({ page }) => {
  await resetAuthState();
  await login(page);
  await expectVisibleFocus(page, "/admin", 30);
  await expectVisibleFocus(page, "/admin/profile", 40);
});

test("the saved dark theme is applied before the first paint", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("theme", "dark");
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-paint") {
          Object.assign(window, { themeAtFirstPaint: document.documentElement.dataset.theme });
        }
      }
    }).observe({ type: "paint", buffered: true });
  });
  for (const path of ["/en", "/fr/blog"]) {
    await page.goto(path);
    await expect
      .poll(() => page.evaluate(() => (window as { themeAtFirstPaint?: string }).themeAtFirstPaint), {
        message: path,
      })
      .toBe("dark");
  }
});

test("reduced motion removes public transitions, animations and smooth scrolling", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/en", "/en/projects", "/en/contact"]) {
    await page.goto(path);
    const longestMs = await page.evaluate(() => {
      const toMs = (v: string) => (v.endsWith("ms") ? Number.parseFloat(v) : Number.parseFloat(v) * 1000);
      let longest = 0;
      for (const el of document.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        for (const value of [...style.transitionDuration.split(","), ...style.animationDuration.split(",")]) {
          longest = Math.max(longest, toMs(value.trim()));
        }
      }
      return longest;
    });
    expect(longestMs, `${path}: a transition or animation still runs`).toBe(0);
    const scroll = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
    expect(scroll, path).not.toBe("smooth");
  }
});
```

- [ ] **Step 2: Run it.**

Run (macOS host): `pnpm e2e:docker e2e/release-polish.spec.ts; echo EXIT=$?`; on Linux/CI: `pnpm e2e e2e/release-polish.spec.ts`.
Expected (checked 2026-12-18 against `1e30a18` with the threshold fix above): `10 passed`, `EXIT=0`. The overflow and theme checks partly repeat `e2e/public-shell.spec.ts` (`/en`,`/fr`,`/vi` at 320 px, theme before first body) and extend them to every public and admin page, 200%/400% zoom and focus rings; keep both. If a later change makes one fail, each failure names its page or control. (If a path in `PUBLIC_PATHS`/`ADMIN_PATHS` is a 404 because a phase named it differently, fix the list from `src/lib/routes.ts` and `src/pages/admin/**`, not the page.)

- [ ] **Step 3: Format.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0` (Vitest/typecheck only; e2e is run in Step 2/4).

- [ ] **Step 4: Fix each failing check in its own commit, if any** (`fix(a11y): visible focus ring on admin form controls`, `fix(ui): stop sideways scroll on /admin/messages at 320 px`, …). Keep fixes minimal and inside existing components and tokens (`src/styles/global.css`, `src/components/**`, `src/layouts/**`). Rerun Step 2 after each; stop when the whole file passes. Record each fix (one line: finding → commit) in `docs/polish-audit.md` in Task 8.6.

- [ ] **Step 5: Commit the spec** (its own commit, after the fixes or before them, but never mixed with a fix).

```bash
git add e2e/release-polish.spec.ts
git commit -m "test(e2e): 320 px, zoom, focus, theme flash and reduced-motion checks"
```

---

### Task 8.6: Audit and polish with `impeccable` and `design-taste-frontend`

**Files:**

- Create: `docs/polish-audit.md`
- Modify: whatever the findings need (separate commits)

**Interfaces:**

- Consumes: `PRODUCT.md` and `DESIGN.md` (Phase 5), the running built site with seeded content, `/Users/lanh/.agents/skills/impeccable/SKILL.md` (commands `audit [target]` → `reference/audit.md`, `polish [target]` → `reference/polish.md`) and `/Users/lanh/.config/pi/skills/design-taste-frontend/SKILL.md` (§4 step 6 finish gate, §5 checklist, `scripts/gate.mjs`).
- Produces: `docs/polish-audit.md` (scores, findings, fixes by commit, waivers, what could not be checked).

- [ ] **Step 1: Run the site with real-looking content.** Seed enough content through the admin (or the e2e seed helpers) that every page has data: profile with portrait, two experiences, skill groups, a project with images, a post with a code block and an image, a résumé PDF, a French and a Vietnamese translation of both. Use a throwaway data folder, not the owner's `data/` (on 2026-12-18 it has 3 projects and 2 posts but no experience, skills or résumé): `rm -rf tmp/audit-data && pnpm build && DATA_DIR=tmp/audit-data HOST=127.0.0.1 PORT=4321 ADMIN_EMAIL=… ADMIN_PASSWORD_HASH=… pnpm start` (stop the owner's `portfolio` container first if it holds port 4321, and start it again afterwards with `docker compose up -d`).

- [ ] **Step 2: `impeccable audit`.** Read `reference/audit.md` in the skill, then audit the public pages (`/en`, `/fr`, `/vi`, `/en/projects`, one project, `/en/blog`, one post, `/en/about`, `/en/resume`, `/en/contact`, the 404) and the admin pages (`/admin/login`, `/admin`, one edit page per record type, `/admin/messages`). The skill's audit documents findings and does not fix them. Write them to `docs/polish-audit.md` with its five dimension scores (accessibility, performance, theming, responsive, anti-patterns), each finding with page, severity (`blocking` / `should` / `nice`) and the checks in this order: 320 px, 200% zoom, keyboard pass, contrast in light and dark (both themes, the admin too), no theme flash, reduced motion (Task 8.5 covers these automatically for the public pages; do the manual look for what the e2e cannot see: focus order making sense, error messages reachable, the Markdown editor's tab pattern, the ScheduleInput).

- [ ] **Step 3: Fix findings, one commit each.** Blocking first, then should. Each fix: change, run `pnpm check`, rerun `pnpm e2e:docker e2e/release-polish.spec.ts` if it touches layout, commit `fix(a11y|ui|perf): <finding>`. Then run `impeccable polish` (read `reference/polish.md`) on the public pages once, for the final pass (spacing, alignment, state coverage, copy), and commit its changes as `style(public): polish pass`. Do not redesign: Phase 5's `DESIGN.md` is normative; if a fix needs a token change, change `DESIGN.md` and `global.css` together (Phase 5's sync test enforces it).

- [ ] **Step 4: `design-taste-frontend` finish gate.** The portfolio is a built site served locally, not a single HTML file; follow the skill's framework-build wording (§4 step 1 and 6): arm the gate with the dev server's URL, then run it.

Use the same flags as Phase 5 Task 5.8 (`--kind` accepts only `tech|software|gaming|product|place|service`; a portfolio is `service`, people are hired; the primary action is the dictionary's `Get in touch`):

```bash
TASTE=~/.config/pi/skills/design-taste-frontend/scripts
node "$TASTE/gate.mjs" --start http://127.0.0.1:4321/en --kind service --category "product engineering work" --primary "Get in touch" --profile .taste-skill/chrome-gate
node "$TASTE/gate.mjs" http://127.0.0.1:4321/en --profile .taste-skill/chrome-gate
```

Fix real findings (three rounds at most, per the skill) and run it again until the last line is `GATE: PASS` or `GATE: OPEN`; then `--start` again for `/fr` and `/vi`. As in Phase 5, `GATE: OPEN` after round 3 is an expected result: the gate also holds taste-kit checks this checks-only use does not adopt (`hero-enter`, `moment-none`, the `.wrap` container rules). A `GATE: SETUP` or `GATE: ERROR` is reported as is, not retried endlessly. A check you judge false goes to `.taste-skill/waivers.json` with its reason (five at most; never edit the kit; Phase 5 already left one, for `main:focus`). `.taste-skill/` is git-ignored as a whole, so nothing from it is committed: copy the waivers and open FAILs into `docs/polish-audit.md`. The gate's copy-lint is advisory for the owner's own words: a flagged word from the owner's real copy is waived, not rewritten.

- [ ] **Step 5: Finish `docs/polish-audit.md`.** Required content: date and commit hash audited; the table of findings with severity, page, status (`fixed in <hash>` / `waived: <reason>` / `open`); the five scores before and after; the `GATE:` lines (en, fr, vi); what could not be checked and why (for example screen-reader run, real phone hardware). No `blocking` item may stay open.

- [ ] **Step 6: Gate and commit.**

Run: `npx --yes prettier@3 --check docs/polish-audit.md` (use `--write` first) and `pnpm check; echo EXIT=$?` → `EXIT=0`.

```bash
git add docs/polish-audit.md
git commit -m "docs(release): polish and audit results"
```

---

### Task 8.7: Docs and gates for Phase 8, then the owner's release checklist

**Files:**

- Modify: `README.md`

**Interfaces:**

- Consumes: Tasks 8.1–8.6.
- Produces: README section; green gates; the owner's checklist in `docs/operations.md`.

- [ ] **Step 1: Update `README.md`.** Replace Phase 1's "Deploy on the home box (LAN)" section with the text below, and add `docs/operations.md` to any docs list the README has. Document only what works.

<!-- prettier-ignore -->
````markdown
## Deploy on the home box (LAN)

```bash
cp .env.example .env    # SITE_URL, PORT_BIND, ADMIN_*, HOST_BACKUP_DIR, …
docker compose up -d --build
```

Update: `git pull && docker compose up -d --build`. The full runbook (first install, health, logs, rotating the admin password, checking contact email, troubleshooting, release checklist) is [`docs/operations.md`](docs/operations.md).

## Backups

Nightly, from the host's cron:

```cron
15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/backup.mjs >> /var/log/portfolio-backup.log 2>&1
```

Each run writes `/backups/<UTC stamp>/` (database via `VACUUM INTO`, `uploads/`) and keeps the 7 latest days. `/backups` is the volume `portfolio-backups`, or `HOST_BACKUP_DIR` (use a folder on a second disk). Restore, with the app stopped:

```bash
docker compose stop app
docker compose run --rm --no-deps app node scripts/backup.mjs restore <stamp>
docker compose up -d
```

`bash scripts/restore-drill.sh` rehearses the whole cycle on throwaway volumes.
````

Also list `docs/polish-audit.md` where the README mentions docs, if it has such a list.

- [ ] **Step 2: Run the gates.**

Run: `pnpm check; echo EXIT=$?` → `EXIT=0`.
Run: `pnpm e2e:docker; echo EXIT=$?` (macOS) or `pnpm e2e; echo EXIT=$?` (Linux/CI) → `EXIT=0`, including `release-polish.spec.ts`.
Run: `bash scripts/image-smoke.sh; echo EXIT=$?` → `EXIT=0`, last line ends `backup ok)`.
Run: `bash scripts/restore-drill.sh; echo EXIT=$?` → `EXIT=0`.
Run: `npx --yes prettier@3 --check docs/operations.md docs/polish-audit.md; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 3: Commit.**

```bash
git add README.md
git commit -m "docs(readme): deploy, backups and runbook links"
```

- [ ] **Step 4: Owner checks.** Hand the branch back with this list; the owner does them on the box after merging (this is the last task of v5's LAN release, and it is the owner's):
  - **Merge and CI.** Open the PR (`YYYY.MM.DD - LAN release: backups, runbook, polish`), merge after review, and confirm the `Quality` workflow is green on `master` (check, e2e, audit, image smoke).
  - **Install or update on the box** following `docs/operations.md` ("First install" or "Deploy an update"); `docker compose ps` shows `healthy`.
  - **Backup.** `HOST_BACKUP_DIR` is on the second disk; one manual backup works; the 03:15 cron entry is installed; the next morning the log shows a written snapshot.
  - **Restore.** `bash scripts/restore-drill.sh` passes on the box; one real restore of a real snapshot done and the site checked; both logged in the drill table of `docs/operations.md` and committed (`docs(ops): record restore drill`).
  - **Contact email.** Send a contact message from the phone; it reaches `CONTACT_TO` and `/admin/messages` shows `delivered` (runbook, "Contact email check").
  - **Content loading** (English): profile (name, headline, intro, bio, links, portrait), experience entries, skills groups, résumé PDF, at least one published project and one published post; open each from a phone on the LAN. French/Vietnamese authored content may follow.
  - **Release boundary (spec §14)** tick the "Release checklist" section of `docs/operations.md` top to bottom. Anything unticked is a reason not to call the LAN release done.
  - **Audit.** Read `docs/polish-audit.md`; no item marked `blocking` or `open`.

---

## Self-review

- **Spec coverage.** §11 Backups (nightly host cron, 7 daily copies, second disk, restore tested once): Tasks 8.1–8.4 (Task 8.0 makes app writes wait for the backup's read lock; offsite stays with the public-launch phase). §13 presentation checks (320 px, 200% zoom, keyboard pass, contrast both themes, no theme flash, plus reduced motion from the audit skill): Task 8.5 automates all but contrast (Phase 5 unit test) and the admin contrast and focus-order eyeballing, which Task 8.6 does with `impeccable audit`; `design-taste-frontend` finish gate: Task 8.6 Step 4. §14 release boundary: the checklist in `docs/operations.md` (Task 8.4) and the owner task (Task 8.7 Step 4). Operations doc contents the owner asked for (first install with `.env` and `admin:hash` and `PORT_BIND`, deploy, health, logs, cron line, restore drill, password rotation, Resend/`CONTACT_TO` check, 403 and permission troubleshooting): Task 8.4. The compose header and README links: Tasks 8.4 and 8.7.
- **Placeholder scan.** No `TODO`/`TBD`. The restore-drill log table and `docs/polish-audit.md` are records the owner and executor fill with real results; their required content is listed.
- **Contract-name consistency.** `DATA_DIR`, `HOST_DATA_DIR`, `APP_UID`/`APP_GID`, `PORT_BIND`, `portfolio-data`, `/healthz`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `pnpm admin:hash`, `login`/`resetAuthState` from `e2e/fixtures.ts`, `localStorage.theme`, `data-theme` as in the parent and earlier phases. New names introduced here (not in the parent's contracts): `BACKUP_DIR`, `BACKUP_KEEP`, `HOST_BACKUP_DIR`, `portfolio-backups`, `scripts/backup.mjs` exports.

## Parent plan changes needed

Already in the parent and the spec (checked 2026-12-18): `BACKUP_DIR`, `BACKUP_KEEP`, `HOST_BACKUP_DIR`; `scripts/backup.mjs`, `scripts/restore-drill.sh`, `test/scripts/backup.test.ts` in the layout; spec §11 names `VACUUM INTO`. Updated with this replan: the parent's `createDb` contract now shows `createClient({ url, timeout: 5_000 })` (Task 8.0).
