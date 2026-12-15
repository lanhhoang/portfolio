import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";

// Public requests must not pay for markdown rendering (spec §5 CPU budget).
const PUBLIC_READ_MODULES = [
  "src/lib/server/content/public.ts",
  "src/lib/server/content/publishing.ts",
  "src/lib/server/context.ts",
  "src/lib/server/db/client.ts",
  "src/lib/server/db/schema.ts",
];

describe("request path", () => {
  test("public read modules do not import the markdown renderer", async () => {
    for (const path of PUBLIC_READ_MODULES) {
      const source = await readFile(path, "utf8");
      expect(source, path).not.toMatch(
        /content\/markdown|from "marked|sanitize-html|highlight\.js/,
      );
    }
  });
});
