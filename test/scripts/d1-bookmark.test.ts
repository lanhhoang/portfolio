import { expect, test, vi } from "vitest";
import { recordBookmark } from "../../scripts/d1-bookmark.mjs";

test("bookmark is validated and logged before returning", async () => {
  const run = vi.fn().mockResolvedValue('{"bookmark":"bookmark-test"}');
  const log = vi.fn();
  expect(await recordBookmark({ databaseId: "db-test", run, log })).toBe("bookmark-test");
  expect(run).toHaveBeenCalledWith(["d1", "time-travel", "get-bookmark", "db-test"]);
  expect(JSON.stringify(log.mock.calls)).toContain("bookmark-test");
});

test.each([
  ["missing bookmark", "{}"],
  ["blank bookmark", '{"bookmark":"  "}'],
  ["non-string bookmark", '{"bookmark":42}'],
  ["null envelope", "null"],
  ["array envelope", '[{"bookmark":"b"}]'],
  ["malformed JSON", "not json"],
])("%s fails without logging success", async (_, stdout) => {
  const run = vi.fn().mockResolvedValue(stdout);
  const log = vi.fn();
  await expect(recordBookmark({ databaseId: "db-test", run, log })).rejects.toThrow(/d1-bookmark/);
  expect(log).not.toHaveBeenCalled();
});

test("a command rejection propagates without logging", async () => {
  const run = vi.fn().mockRejectedValue(new Error("cf d1 time-travel failed (exit 1)"));
  const log = vi.fn();
  await expect(recordBookmark({ databaseId: "db-test", run, log })).rejects.toThrow(/exit 1/);
  expect(log).not.toHaveBeenCalled();
});

test("the log line names database, time, SHA and bookmark", async () => {
  const log = vi.fn();
  await recordBookmark({
    databaseId: "db-test",
    run: async () => '{"bookmark":"bm"}',
    log,
    sha: "abc123",
    now: () => new Date("2026-12-20T00:00:00Z"),
  });
  expect(log).toHaveBeenCalledWith(
    "d1-bookmark: database db-test at 2026-12-20T00:00:00.000Z sha abc123 bookmark bm",
  );
});
