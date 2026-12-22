import { createClient } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Cell, packBatches, parentFirst, sqlLiteral } from "../../scripts/push-to-cf-sql.mjs";
import { encodeBatch, MAX_STATEMENT_BYTES } from "../../scripts/remote-d1.mjs";
import { openD1, probeMiniflare } from "../helpers/d1-export.mjs";

const probe = await probeMiniflare();
if (!probe.ok && process.env.CI) throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const hex = (text: string) => Buffer.from(text).toString("hex").toUpperCase();
const text = (value: string): Cell => ({ type: "text", value });

const ACCEPTED: [string, Cell, string, string | null][] = [
  ["null", { type: "null" }, "null", null],
  ["zero", { type: "integer", value: 0n }, "integer", "0"],
  ["negative", { type: "integer", value: -42n }, "integer", "-42"],
  ["int64 min", { type: "integer", value: -(2n ** 63n) }, "integer", "-9223372036854775808"],
  ["int64 max", { type: "integer", value: 2n ** 63n - 1n }, "integer", "9223372036854775807"],
  ["empty text", text(""), "text", ""],
  ["quotes", text(`O'Brien said "hi" ''`), "text", hex(`O'Brien said "hi" ''`)],
  ["backslashes", text("a\\nb\\\\'"), "text", hex("a\\nb\\\\'")],
  ["semicolons", text("a; -- b /* c */"), "text", hex("a; -- b /* c */")],
  ["line breaks", text("a\r\nb\rc\nd"), "text", hex("a\r\nb\rc\nd")],
  ["NUL", text("a'\0b\0"), "text", hex("a'\0b\0")],
  ["Unicode", text("Việt 🇻🇳 É"), "text", hex("Việt 🇻🇳 É")],
  ["fraction", { type: "real", value: 0.1 }, "real", "0.1"],
  ["whole real", { type: "real", value: 3 }, "real", "3.0"],
  ["large real", { type: "real", value: 1e300 }, "real", "1.0e+300"],
  ["empty blob", { type: "blob", hex: "" }, "blob", ""],
  ["blob", { type: "blob", hex: "00FF27" }, "blob", "00FF27"],
];

const READ =
  "select typeof(v) as t, case typeof(v) when 'null' then null when 'integer' then cast(v as text) when 'real' then cast(v as text) else hex(cast(v as blob)) end as h from proof";

describe("sqlLiteral", () => {
  test.each(ACCEPTED)("%s round-trips through libsql", async (_, cell, type, stored) => {
    const db = createClient({ url: ":memory:" });
    try {
      await db.execute("create table proof(v)");
      await db.execute(`insert into proof values (${sqlLiteral(cell)})`);
      const { rows } = await db.execute(READ);
      expect([rows[0].t, rows[0].h]).toEqual([type, stored]);
    } finally {
      db.close();
    }
  });

  describe.skipIf(!probe.ok)("local D1", () => {
    let d1: Awaited<ReturnType<typeof openD1>>;
    beforeAll(async () => {
      d1 = await openD1();
      await d1.binding.prepare("create table proof(v)").run();
    }, 60_000);
    afterAll(() => d1?.dispose());

    test.each(ACCEPTED)("%s round-trips", async (_, cell, type, stored) => {
      await d1.binding.batch([
        d1.binding.prepare("delete from proof"),
        d1.binding.prepare(`insert into proof values (${sqlLiteral(cell)})`),
      ]);
      expect(await d1.binding.prepare(READ).raw()).toEqual([[type, stored]]);
    });
  });

  test("ordinary text is quoted and only NUL text is hex-encoded", () => {
    expect(sqlLiteral(text("it's\n"))).toBe("'it''s\n'");
    expect(sqlLiteral(text("a\0"))).toBe("CAST(X'6100' AS TEXT)");
  });

  test.each([
    ["int64 overflow", { type: "integer", value: 2n ** 63n }],
    ["int64 underflow", { type: "integer", value: -(2n ** 63n) - 1n }],
    ["number integer", { type: "integer", value: Number.MAX_SAFE_INTEGER + 1 }],
    ["infinite real", { type: "real", value: Number.POSITIVE_INFINITY }],
    ["NaN real", { type: "real", value: Number.NaN }],
    ["bigint real", { type: "real", value: 1n }],
    ["odd hex", { type: "blob", hex: "ABC" }],
    ["hostile hex", { type: "blob", hex: "00' or '1" }],
    ["lone surrogate", { type: "text", value: "a\ud800" }],
    ["non-string text", { type: "text", value: 1 }],
    ["unknown tag", { type: "boolean", value: true }],
    ["untagged string", "x"],
    ["boolean", true],
    ["null value", null],
    ["undefined", undefined],
  ])("%s is refused without echoing the value", (_, cell) => {
    expect(() => sqlLiteral(cell as never)).toThrow(/cell/);
  });
});

describe("parentFirst", () => {
  test("orders parents before children and rejects cycles", () => {
    expect(
      parentFirst(
        new Map([
          ["a_child", ["z_parent"]],
          ["m", []],
          ["z_parent", []],
        ]),
      ),
    ).toEqual(["m", "z_parent", "a_child"]);
    expect(() =>
      parentFirst(
        new Map([
          ["a", ["b"]],
          ["b", ["a"]],
        ] as [string, string[]][]),
      ),
    ).toThrow(/cycle/);
    expect(() => parentFirst(new Map([["a", ["gone"]]]))).toThrow(/gone/);
  });
});

describe("packBatches", () => {
  const caps = { bytes: 48 * 1024, statements: 50 };
  const size = (batch: string[]) =>
    Buffer.byteLength(encodeBatch(batch.map((sql) => ({ sql, params: [] }))));

  test("keeps order and splits at the statement cap", () => {
    const all = Array.from({ length: 101 }, (_, i) => `select ${i}`);
    const batches = packBatches(all);
    expect(batches.map((b) => b.length)).toEqual([50, 50, 1]);
    expect(batches.flat()).toEqual(all);
  });

  test("splits at the byte cap, measured on the serialized UTF-8 JSON", () => {
    const all = Array.from({ length: 12 }, () => `select '${'é"\n'.repeat(1500)}'`);
    const batches = packBatches(all);
    expect(batches.flat()).toEqual(all);
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) expect(size(batch)).toBeLessThanOrEqual(caps.bytes);
    // Maximal: the next statement would not have fitted.
    expect(size([...batches[0], batches[1][0]])).toBeGreaterThan(caps.bytes);
  });

  test("a statement above the batch cap travels alone", () => {
    const big = `select '${"x".repeat(60_000)}'`;
    expect(packBatches(["select 1", big, "select 2"])).toEqual([["select 1"], [big], ["select 2"]]);
  });

  test("a statement above the SQL or argument limit is refused", () => {
    expect(() => packBatches([`select '${"x".repeat(MAX_STATEMENT_BYTES)}'`])).toThrow(/exceeds/);
    // 90 kB of SQL, but JSON escaping doubles it.
    expect(() => packBatches([`select '${"\n".repeat(90_000)}'`])).toThrow(/exceeds/);
  });
});
