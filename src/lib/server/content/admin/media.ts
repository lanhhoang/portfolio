import { z } from "astro/zod";
import { renderMarkdown } from "../../../content/markdown";
import { type FormResult, parseForm } from "../../forms";
import { type AdminDeps, fail, storeUpload } from "./shared";

const uploadSchema = z.object({ kind: z.enum(["image", "pdf"]).default("image") });

/** Validates and stores one file for islands; returns its key. Files are public by unguessable key. */
export async function uploadMedia(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ key: string }>> {
  const parsed = parseForm(uploadSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const entry = fd.get("file");
  if (!(entry instanceof File) || entry.size === 0) {
    return fail(fd, { file: "Choose a file to upload." });
  }
  const stored = await storeUpload(deps.storage, entry, parsed.data.kind);
  if (!stored.ok) return fail(fd, { file: stored.error });
  return { ok: true, data: { key: stored.key ?? "" } };
}

const previewSchema = z.object({
  md: z.string().max(200_000, "Keep this under 200,000 characters."),
});

/** Same pipeline as saving, nothing stored. */
export function previewMarkdown(
  fd: FormData,
): { ok: true; html: string } | { ok: false; error: string } {
  const parsed = parseForm(previewSchema, fd);
  if (!parsed.success) return { ok: false, error: parsed.errors.md ?? "Nothing to preview." };
  return { ok: true, html: renderMarkdown(parsed.data.md) };
}
