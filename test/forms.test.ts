import { z } from "astro/zod";
import { expect, test } from "vitest";
import { parseForm } from "../src/lib/server/forms";

const schema = z.object({
  title: z.string().trim().min(1, "Enter a title."),
  count: z.coerce.number().int("Whole number only.").min(1, "At least 1."),
  note: z.string().optional(),
});

function fd(entries: [string, string | File][]): FormData {
  const form = new FormData();
  for (const [k, v] of entries) form.append(k, v);
  return form;
}

test("parseForm returns parsed data for valid input", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "  Hello "],
      ["count", "3"],
    ]),
  );
  expect(result).toEqual({ success: true, data: { title: "Hello", count: 3 } });
});

test("parseForm maps the first issue per field and echoes string values without files", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "   "],
      ["count", "0.5"],
      ["upload", new File(["x"], "a.png", { type: "image/png" })],
    ]),
  );
  expect(result).toEqual({
    success: false,
    errors: { title: "Enter a title.", count: "Whole number only." },
    values: { title: "   ", count: "0.5" },
  });
});

test("parseForm keeps the first value of a repeated field", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "a"],
      ["title", "b"],
      ["count", "1"],
    ]),
  );
  expect(result.success && result.data.title).toBe("a");
});

test("parseForm reports object-level issues under form", () => {
  const pair = z
    .object({ a: z.string(), b: z.string() })
    .refine((v) => v.a === v.b, { message: "Values must match." });
  expect(
    parseForm(
      pair,
      fd([
        ["a", "1"],
        ["b", "2"],
      ]),
    ),
  ).toEqual({
    success: false,
    errors: { form: "Values must match." },
    values: { a: "1", b: "2" },
  });
});
