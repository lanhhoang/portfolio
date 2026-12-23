import { z } from "astro/zod";
import { siteSettings } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { type AdminDeps, checkbox } from "./shared";

const schema = z.object({ openingSoon: checkbox });

/** Turns the opening page on or off; any other setting in the row is left alone. */
export async function saveOpeningSoon(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(schema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const values = { openingSoon: parsed.data.openingSoon, updatedAt: deps.now };
  await deps.db
    .insert(siteSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: siteSettings.id, set: values });
  return { ok: true };
}
