// Plain ESM (runs under `node` directly): a genuine Miniflare D1 export of the real migrations
// plus seeded rows. The dump is the output of Miniflare's own exporter, the one behind
// `wrangler d1 export --local`; nothing here serializes rows by hand.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/d1";
import { migrate } from "drizzle-orm/d1/migrator";
import { Miniflare } from "miniflare";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** A valid media key (matches MEDIA_KEY) that the seeded rows reference. */
export const MEDIA_KEY_SEEDED = "0123456789abcdef0123456789abcdef.png";
/** Text with a newline, stored in `experience_translations.summary_md`. */
export const NEWLINE_TEXT = "line one\nline two";

function open() {
  return new Miniflare({
    resourcePersistencePath: undefined,
    enableDevRegistry: false,
    telemetry: { enabled: false },
    workers: [
      {
        config: {
          name: "portfolio",
          compatibilityDate: "2026-12-01",
          env: { DB: { type: "d1" } },
          manifest: {
            mainModule: "m.mjs",
            modules: {
              "m.mjs": {
                type: "esm",
                contents: "export default { fetch() { return new Response('ok') } }",
              },
            },
          },
        },
      },
    ],
  });
}

/** Whether Miniflare can start here; `reason` says why not. */
export async function probeMiniflare() {
  const mf = open();
  try {
    await mf.ready;
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  } finally {
    await mf.dispose().catch(() => {});
  }
}

/** A running, empty in-memory D1 with Miniflare's genuine exporter. */
export async function openD1() {
  const mf = open();
  try {
    await mf.ready;
    const binding = await mf.getD1Database("DB");
    return {
      binding,
      dispose: () => mf.dispose(),
      migrate: () => migrate(drizzle(binding), { migrationsFolder: MIGRATIONS }),
      exportSql: async () =>
        (await binding.prepare("PRAGMA miniflare_d1_export(?,?,?);").bind(0, 0).raw())[0].join(
          "\n",
        ),
    };
  } catch (error) {
    await mf.dispose().catch(() => {});
    throw error;
  }
}

const SEED = [
  "INSERT INTO experiences (id, organization, location, started_on, position) VALUES (1, 'Acme', 'Paris', '2020-01-01', 0)",
  `INSERT INTO experience_translations (experience_id, locale, role, summary_md, summary_html) VALUES (1, 'en', 'Engineer', '${NEWLINE_TEXT.replace("\n", "'||char(10)||'")}', '<p>x</p>')`,
  "INSERT INTO experience_translations (experience_id, locale, role) VALUES (1, 'fr', 'Ingénieur')",
  `INSERT INTO posts (id, cover_key, created_at, updated_at) VALUES (1, '${MEDIA_KEY_SEEDED}', 1, 1)`,
  "INSERT INTO tags (id, created_at) VALUES (1, 1)",
  "INSERT INTO tag_translations (tag_id, locale, name, slug) VALUES (1, 'en', 'Tag', 'tag')",
  "INSERT INTO post_tags (post_id, tag_id) VALUES (1, 1)",
  "INSERT INTO post_translations (post_id, locale, title, slug, updated_at) VALUES (1, 'en', 'Hello', 'hello', 1)",
  "INSERT INTO login_attempts (ip_hash, created_at) VALUES ('a', 1), ('b', 2), ('c', 3)",
];

/**
 * Starts Miniflare, applies the real migrations, seeds rows and exports with the genuine exporter.
 * @param {{ tables?: string[], noSchema?: boolean, noData?: boolean }} [options] `tables` narrows the export
 * @returns {Promise<{ sql: string, tracking: { hash: string, created_at: number }[], mediaKey: string, newlineText: string }>}
 */
export async function exportD1({ tables = [], noSchema = false, noData = false } = {}) {
  const mf = open();
  try {
    await mf.ready;
    const binding = await mf.getD1Database("DB");
    await migrate(drizzle(binding), { migrationsFolder: MIGRATIONS });
    for (const statement of SEED) await binding.prepare(statement).run();
    const rows = await binding
      .prepare("PRAGMA miniflare_d1_export(?,?,?);")
      .bind(noSchema ? 1 : 0, noData ? 1 : 0, ...tables)
      .raw();
    const tracking = (
      await binding
        .prepare("select hash, created_at from __drizzle_migrations order by created_at")
        .all()
    ).results;
    return {
      sql: rows[0].join("\n"),
      tracking,
      mediaKey: MEDIA_KEY_SEEDED,
      newlineText: NEWLINE_TEXT,
    };
  } finally {
    await mf.dispose().catch(() => {});
  }
}
