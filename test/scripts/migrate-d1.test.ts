import { expect, test } from "vitest";
import { parseMode } from "../../scripts/migrate-d1.mjs";

test("--local selects local mode", () => {
  expect(parseMode(["--local"])).toBe("local");
});
test("anything else throws", () => {
  expect(() => parseMode([])).toThrow();
  expect(() => parseMode(["--remote"])).toThrow();
  expect(() => parseMode(["--local", "--local"])).toThrow();
  expect(() => parseMode(["--bogus"])).toThrow();
});
