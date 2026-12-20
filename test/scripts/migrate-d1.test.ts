import { expect, test, vi } from "vitest";
import { parseMode } from "../../scripts/migrate-d1.mjs";
import { createRemoteD1 } from "../../scripts/remote-d1.mjs";

test("--local and --remote select their modes", () => {
  expect(parseMode(["--local"])).toBe("local");
  expect(parseMode(["--remote"])).toBe("remote");
});
test.each([
  [[]],
  [["--local", "--remote"]],
  [["--remote", "--local"]],
  [["--local", "--local"]],
  [["--remote", "--remote"]],
  [["--bogus"]],
  [["--remote", "--bogus"]],
  [["remote"]],
])("%j throws", (argv) => {
  expect(() => parseMode(argv)).toThrow(/usage/);
});

test("bound string SQL reaches remote raw without losing column order", async () => {
  const run = vi.fn().mockResolvedValue(
    JSON.stringify([
      {
        success: true,
        meta: {},
        results: { columns: ["b", "a"], rows: [["2", "1"]] },
      },
    ]),
  );
  const db = createRemoteD1({ databaseId: "test-uuid", run });
  expect(await db.prepare("select ? as b, ? as a").bind("2", "1").raw()).toEqual([["2", "1"]]);
  expect(run).toHaveBeenCalledWith([
    "d1",
    "raw",
    "test-uuid",
    "--batch",
    JSON.stringify([{ sql: "select ? as b, ? as a", params: ["2", "1"] }]),
  ]);
});
