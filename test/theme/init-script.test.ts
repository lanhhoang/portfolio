import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { THEME_INIT_SCRIPT } from "../../src/lib/theme/init-script";

function run(stored: string | null | "throws"): string | undefined {
  const root: { dataset: { theme?: string } } = { dataset: {} };
  runInNewContext(THEME_INIT_SCRIPT, {
    document: { documentElement: root },
    localStorage: {
      getItem: () => {
        if (stored === "throws") throw new Error("blocked");
        return stored;
      },
    },
  });
  return root.dataset.theme;
}

test("the init script applies a saved theme before first paint", () => {
  expect(run("dark")).toBe("dark");
  expect(run("light")).toBe("light");
});

test("the init script falls back to system for nothing, junk or blocked storage", () => {
  expect(run(null)).toBe("system");
  expect(run("purple")).toBe("system");
  expect(run("throws")).toBe("system");
});
