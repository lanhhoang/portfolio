import { expect, test } from "vitest";
import { nextTheme } from "../../src/lib/theme/next-theme";

test.each([
  [false, ["system", "dark", "light", "system"]],
  [true, ["system", "light", "dark", "system"]],
] as const)("the first click always changes what is seen (dark device: %s)", (dark, order) => {
  for (let i = 0; i < 3; i++) expect(nextTheme(order[i], dark)).toBe(order[i + 1]);
});
