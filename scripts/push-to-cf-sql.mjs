// Lossless SQLite reads and SQL literals for `push:cf` and its comparator. Values travel as typed
// cells read through hex or decimal text, never through a JavaScript number or a direct text read
// (libsql cuts text at a NUL). Errors name a table and column, never a value.
import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";
import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../src/lib/server/db/schema.ts";
import { DB_FILE, UPLOADS_DIR } from "./backup.mjs";
import { MEDIA_KEY } from "./pull-prod.mjs";
import { MAX_BATCH_BYTES, MAX_STATEMENT_BYTES } from "./remote-d1.mjs";

/**
 * @typedef {{ type: "null" }
 *   | { type: "integer", value: bigint }
 *   | { type: "real", value: number }
 *   | { type: "text", value: string }
 *   | { type: "blob", hex: string }} Cell
 */
/**
 * @typedef {object} Table
 * @property {string} name
 * @property {string[]} columns
 * @property {string[]} parents tables its foreign keys reference
 * @property {string} shape canonical columns and foreign keys, for comparison
 * @property {Cell[][]} rows
 */
/**
 * @typedef {object} Dataset
 * @property {Table[]} tables parents before children
 * @property {string[]} tracking one `<hash> <created_at>` per migration, in order
 * @property {string[]} objects definitions of tables, indexes, triggers and views, sorted
 * @property {{ name: string, seq: bigint }[]} sequence AUTOINCREMENT marks of application tables
 */

/** Local caps, well under D1's documented limits: rows are grouped and batches packed up to these. */
const GROUP_BYTES = 32 * 1024;
const BATCH_BYTES = 48 * 1024;
const BATCH_STATEMENTS = 50;

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const HEX = /^(?:[0-9A-F]{2})*$/;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const TRACKING_SQL =
  "select hash, cast(created_at as text) as at from __drizzle_migrations order by created_at";
/** Application tables only: no tracking, SQLite or D1 internals. */
export const TABLES_SQL =
  "select name from sqlite_schema where type = 'table' and name <> '__drizzle_migrations' and name not glob 'sqlite_*' and name not glob '_cf_*' order by name";

/**
 * Definitions of tables, indexes, triggers and views. Pragmas show neither AUTOINCREMENT, CHECK nor
 * what a unique index covers, and saves rely on all three.
 */
export const OBJECTS_SQL =
  "select type, name, sql from sqlite_schema where sql is not null and tbl_name <> '__drizzle_migrations' and tbl_name not glob 'sqlite_*' and tbl_name not glob '_cf_*'";

/** @param {Record<string, unknown>[]} rows from `OBJECTS_SQL` */
export const schemaObjects = (rows) =>
  rows
    // D1's export adds IF NOT EXISTS to tables with a double-quoted name.
    .map((r) =>
      String(r.sql)
        .replace(/\s+/g, " ")
        .replace(/^(CREATE TABLE) IF NOT EXISTS /i, "$1 "),
    )
    .sort();

/** @param {string} id */
export const quoteId = (id) => `"${id.replaceAll('"', '""')}"`;

/**
 * One cell as a SQL literal that stores the same type and bytes.
 * @param {Cell} cell
 * @returns {string}
 */
export function sqlLiteral(cell) {
  switch (cell?.type) {
    case "null":
      return "NULL";
    case "integer":
      if (typeof cell.value !== "bigint" || cell.value < INT64_MIN || cell.value > INT64_MAX)
        throw new TypeError("integer cell is not an int64 bigint");
      return String(cell.value);
    case "real": {
      if (typeof cell.value !== "number" || !Number.isFinite(cell.value))
        throw new TypeError("real cell is not a finite number");
      const digits = String(cell.value);
      return /[.e]/.test(digits) ? digits : `${digits}.0`;
    }
    case "text":
      if (typeof cell.value !== "string" || !cell.value.isWellFormed())
        throw new TypeError("text cell is not well-formed text");
      return cell.value.includes("\0")
        ? `CAST(X'${Buffer.from(cell.value).toString("hex")}' AS TEXT)`
        : `'${cell.value.replaceAll("'", "''")}'`;
    case "blob":
      if (typeof cell.hex !== "string" || !HEX.test(cell.hex))
        throw new TypeError("blob cell is not hex");
      return `X'${cell.hex}'`;
    default:
      throw new TypeError("unknown cell type");
  }
}

/**
 * Table names ordered parents first, alphabetical among equals.
 * @param {Map<string, string[]>} parents
 * @returns {string[]}
 */
export function parentFirst(parents) {
  /** @type {string[]} */
  const order = [];
  const visiting = new Set();
  /** @param {string} name */
  const visit = (name) => {
    if (order.includes(name)) return;
    const above = parents.get(name);
    if (!above) throw new Error(`schema: a foreign key references unknown table ${name}`);
    if (visiting.has(name)) throw new Error(`schema: foreign key cycle through ${name}`);
    visiting.add(name);
    for (const parent of above) visit(parent);
    order.push(name);
  };
  // Childless-first keeps independent tables ahead, matching a plain topological listing.
  const names = [...parents.keys()].sort();
  for (const name of names.filter((n) => parents.get(n)?.length === 0)) visit(name);
  for (const name of names) visit(name);
  return order;
}

/** Every table in schema.ts, sorted. @returns {string[]} */
export function applicationTables() {
  return Object.values(schema)
    .filter((value) => is(value, SQLiteTable))
    .map((table) => getTableName(table))
    .sort();
}

/**
 * Canonical columns and foreign keys from `PRAGMA table_xinfo` and `foreign_key_list` rows.
 * @param {Record<string, unknown>[]} columns
 * @param {Record<string, unknown>[]} keys
 */
export function tableShape(columns, keys) {
  return JSON.stringify({
    columns: columns.map((c) => [
      c.name,
      String(c.type).toUpperCase(),
      Number(c.notnull),
      c.dflt_value,
      Number(c.pk),
      Number(c.hidden),
    ]),
    keys: keys.map((k) => JSON.stringify([k.table, k.from, k.to, k.on_update, k.on_delete])).sort(),
  });
}

/**
 * @param {unknown} type
 * @param {unknown} value
 * @param {string} where
 * @returns {Cell}
 */
function decodeCell(type, value, where) {
  if (type === "null") return { type: "null" };
  if (type === "integer" && typeof value === "string" && /^-?\d+$/.test(value))
    return { type: "integer", value: BigInt(value) };
  if (type === "text" && typeof value === "string" && HEX.test(value)) {
    try {
      return { type: "text", value: utf8.decode(Buffer.from(value, "hex")) };
    } catch {
      throw new Error(`${where}: text is not valid UTF-8`);
    }
  }
  throw new Error(`${where}: unexpected stored type ${type}`);
}

/**
 * The checked paths of a snapshot. `manifest.json` is what tells a snapshot from a live data
 * directory: an open database can look closed between two writes. The journal checks only make
 * sure that reading creates no side files. A copy that lost files no longer matches its manifest.
 * @param {string} dir
 * @returns {{ db: string, uploads: string, manifest: Record<string, any> }}
 */
export function datasetPaths(dir) {
  const db = resolve(dir, DB_FILE);
  const uploads = resolve(dir, UPLOADS_DIR);
  if (!lstatSync(db, { throwIfNoEntry: false })?.isFile())
    throw new Error(`no regular ${DB_FILE} in the data directory`);
  if (!lstatSync(uploads, { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`no regular ${UPLOADS_DIR}/ in the data directory`);
  if (!lstatSync(resolve(dir, "manifest.json"), { throwIfNoEntry: false })?.isFile())
    throw new Error(
      "not a snapshot (no manifest.json); use one made by backup.mjs or pull-prod.mjs",
    );
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(resolve(dir, "manifest.json"), "utf8"));
  } catch {
    throw new Error("manifest.json is unreadable");
  }
  const files = readdirSync(uploads).length;
  if (files !== manifest?.uploads)
    throw new Error(`incomplete snapshot: ${files} of ${manifest?.uploads} uploads`);
  const header = Buffer.alloc(20);
  const fd = openSync(db, "r");
  try {
    readSync(fd, header, 0, 20, 0);
  } finally {
    closeSync(fd);
  }
  // Bytes 18 and 19 are 2 in WAL mode, where even a read creates -wal and -shm files.
  if (
    header[18] === 2 ||
    header[19] === 2 ||
    ["-wal", "-shm", "-journal"].some((s) => existsSync(db + s))
  )
    throw new Error("the database is live or in WAL mode; use a snapshot made by backup.mjs");
  if (statSync(db).size !== manifest.dbBytes)
    throw new Error(`incomplete snapshot: ${DB_FILE} does not have the size in manifest.json`);
  return { db, uploads, manifest };
}

/**
 * Names of the media files, all flat regular files with a valid key.
 * @param {string} uploads
 * @returns {string[]}
 */
export function mediaKeys(uploads) {
  return readdirSync(uploads)
    .sort()
    .map((name) => {
      if (!MEDIA_KEY.test(name) || !lstatSync(join(uploads, name)).isFile())
        throw new Error("uploads: found an entry that is not a media file");
      return name;
    });
}

/**
 * Refuses files whose bytes do not match their name, a prefix of the SHA-256 of the contents
 * (`contentKey` in src/lib/content/uploads.ts).
 * @param {string} uploads
 * @param {string[]} keys
 */
export function assertIntact(uploads, keys) {
  const damaged = keys.filter((key) => {
    const hash = createHash("sha256")
      .update(readFileSync(join(uploads, key)))
      .digest("hex");
    return hash.slice(0, 32) !== key.slice(0, 32);
  });
  if (damaged.length > 0)
    throw new Error(`uploads: ${damaged.length} file(s) damaged, first ${damaged[0]}`);
}

/**
 * Reads tracking, sequence marks and every application row in one read transaction.
 * @param {string} dbPath
 * @returns {Promise<Dataset>}
 */
export async function readDataset(dbPath) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    const tx = await client.transaction("read");
    try {
      const all = async (/** @type {string} */ sql) =>
        /** @type {Record<string, unknown>[]} */ ((await tx.execute(sql)).rows);
      if ((await all("PRAGMA integrity_check"))[0]?.integrity_check !== "ok")
        throw new Error("source: integrity_check failed");
      if ((await all("PRAGMA foreign_key_check")).length > 0)
        throw new Error("source: foreign_key_check found violations");

      const names = (await all(TABLES_SQL)).map((r) => String(r.name));
      const expected = applicationTables();
      if (names.join() !== expected.join())
        throw new Error("source: tables differ from src/lib/server/db/schema.ts");
      const objects = schemaObjects(await all(OBJECTS_SQL));
      const tracking = (await all(TRACKING_SQL)).map((r) => `${r.hash} ${r.at}`);

      /** @type {Map<string, Table>} */
      const tables = new Map();
      for (const name of names) {
        const info = await all(`PRAGMA table_xinfo(${quoteId(name)})`);
        const keys = await all(`PRAGMA foreign_key_list(${quoteId(name)})`);
        const columns = info.map((c) => String(c.name));
        const cells = columns.map((column, i) => {
          const c = quoteId(column);
          return `typeof(${c}) as t${i}, case typeof(${c}) when 'integer' then cast(${c} as text) when 'text' then hex(cast(${c} as blob)) end as v${i}`;
        });
        const rows = (await all(`select ${cells.join(", ")} from ${quoteId(name)}`)).map((row) =>
          columns.map((column, i) => {
            const cell = decodeCell(row[`t${i}`], row[`v${i}`], `${name}.${column}`);
            if (cell.type !== "null" && cell.type !== String(info[i].type).toLowerCase())
              throw new Error(`${name}.${column}: ${cell.type} stored in a ${info[i].type} column`);
            return cell;
          }),
        );
        const parents = [...new Set(keys.map((k) => String(k.table)))].sort();
        tables.set(name, { name, columns, parents, shape: tableShape(info, keys), rows });
      }

      const sequence = [];
      for (const row of await all(
        "select name, typeof(seq) as t, cast(seq as text) as seq from sqlite_sequence order by name",
      )) {
        const table = tables.get(String(row.name));
        if (!table) continue;
        const mark = decodeCell(row.t, row.seq, `sqlite_sequence of ${table.name}`);
        const id = table.columns.indexOf("id");
        if (
          mark.type !== "integer" ||
          table.rows.some((r) => r[id]?.type === "integer" && r[id].value > mark.value)
        )
          throw new Error(`sqlite_sequence of ${table.name} is below its highest id`);
        sequence.push({ name: table.name, seq: mark.value });
      }

      const order = parentFirst(new Map([...tables].map(([name, t]) => [name, t.parents])));
      return {
        tables: order.map((name) => /** @type {Table} */ (tables.get(name))),
        tracking,
        objects,
        sequence,
      };
    } finally {
      tx.close();
    }
  } finally {
    client.close();
  }
}

/**
 * Refuses values D1's SQL export cannot carry: a pull after the push could never match, and a NUL
 * would stop every later pull.
 * @param {Dataset} source
 */
export function assertExportable(source) {
  for (const { name, seq } of source.sequence)
    if (!Number.isSafeInteger(Number(seq)))
      throw new Error(
        `sqlite_sequence of ${name}: the mark is beyond 2^53, which D1 cannot export`,
      );
  for (const table of source.tables)
    for (const row of table.rows)
      for (const [i, cell] of row.entries()) {
        const where = `${table.name}.${table.columns[i]}`;
        if (cell.type === "text" && cell.value.includes("\0"))
          throw new Error(`${where}: a text value holds a NUL, which D1 cannot export`);
        if (cell.type === "integer" && !Number.isSafeInteger(Number(cell.value)))
          throw new Error(`${where}: an integer is beyond 2^53, which D1 cannot export exactly`);
      }
}

/** Bytes one statement takes inside the serialized batch. @param {string} sql */
const jsonBytes = (sql) => Buffer.byteLength(JSON.stringify({ sql }));

/**
 * The whole replacement, in order: delete children first, insert parents first with original ids,
 * then set the AUTOINCREMENT marks. Tracking and internal tables are never named.
 * @param {Dataset} source
 * @returns {string[]}
 */
export function buildReplacement(source) {
  const statements = source.tables.toReversed().map((t) => `DELETE FROM ${quoteId(t.name)}`);
  for (const table of source.tables) {
    const head = `INSERT INTO ${quoteId(table.name)} (${table.columns.map(quoteId).join(", ")}) VALUES `;
    let group = "";
    for (const row of table.rows) {
      const tuple = `(${row.map(sqlLiteral).join(", ")})`;
      const bytes = Buffer.byteLength(head + tuple);
      if (bytes > MAX_STATEMENT_BYTES || jsonBytes(head + tuple) + 2 > MAX_BATCH_BYTES)
        throw new Error(
          `${table.name}: a row statement of ${bytes} bytes exceeds the effective SQL/transport limit (${MAX_STATEMENT_BYTES} bytes of SQL, ${MAX_BATCH_BYTES} serialized)`,
        );
      if (group && jsonBytes(`${head}${group}, ${tuple}`) > GROUP_BYTES) {
        statements.push(head + group);
        group = "";
      }
      group = group ? `${group}, ${tuple}` : tuple;
    }
    if (group) statements.push(head + group);
  }
  const names = source.tables.map((t) => sqlLiteral({ type: "text", value: t.name }));
  statements.push(`DELETE FROM sqlite_sequence WHERE name IN (${names.join(", ")})`);
  if (source.sequence.length > 0) {
    const marks = source.sequence.map(
      ({ name, seq }) =>
        `(${sqlLiteral({ type: "text", value: name })}, ${sqlLiteral({ type: "integer", value: seq })})`,
    );
    statements.push(`INSERT INTO sqlite_sequence (name, seq) VALUES ${marks.join(", ")}`);
  }
  return statements;
}

/**
 * Packs statements, in order, into batches under the local caps. One larger statement travels alone.
 * @param {string[]} statements
 * @returns {string[][]}
 */
export function packBatches(statements) {
  /** @type {string[][]} */
  const batches = [];
  let size = 0;
  for (const sql of statements) {
    const bytes = jsonBytes(sql) + 1; // plus a comma or bracket
    if (Buffer.byteLength(sql) > MAX_STATEMENT_BYTES || bytes + 1 > MAX_BATCH_BYTES)
      throw new Error("a statement exceeds the effective SQL/transport limit");
    const last = batches.at(-1);
    if (last && last.length < BATCH_STATEMENTS && size + bytes <= BATCH_BYTES) {
      last.push(sql);
      size += bytes;
    } else {
      batches.push([sql]);
      size = bytes + 1;
    }
  }
  return batches;
}
