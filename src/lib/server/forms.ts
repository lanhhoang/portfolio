import type { z } from "astro/zod";

export type FormResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; errors: Record<string, string>; values: Record<string, string> };

/** Reads string fields from FormData (Files skipped), runs schema.safeParse, maps the first issue per path to errors. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  fd: FormData,
):
  | { success: true; data: z.infer<S> }
  | { success: false; errors: Record<string, string>; values: Record<string, string> } {
  const values: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value === "string" && !(key in values)) values[key] = value;
  }
  const parsed = schema.safeParse(values);
  if (parsed.success) return { success: true, data: parsed.data };
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    if (!(key in errors)) errors[key] = issue.message;
  }
  return { success: false, errors, values };
}
