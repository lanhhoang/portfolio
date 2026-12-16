import type { AdminDeps } from "../../src/lib/server/content/admin/shared";
import type { Db } from "../../src/lib/server/db/client";
import { memoryStorage } from "../../src/lib/server/storage";
import { createTestDb, T0 } from "../helpers/db";

/** Fresh database, in-memory storage and the fixed clock. */
export async function adminDeps(now: Date = T0): Promise<AdminDeps & { db: Db }> {
  return { db: await createTestDb(), storage: memoryStorage(), now };
}

/** FormData from a plain object; arrays become repeated fields, Files are appended as is. */
export function form(fields: Record<string, string | string[] | File>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const v of value) fd.append(key, v);
    else fd.append(key, value);
  }
  return fd;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** A tiny file whose magic bytes say PNG. */
export function pngFile(name = "cover.png", extra = 0): File {
  const bytes = new Uint8Array(64);
  bytes.set(PNG);
  bytes[63] = extra;
  return new File([bytes], name, { type: "image/png" });
}
/** A tiny file whose magic bytes say PDF. */
export function pdfFile(name = "resume.pdf"): File {
  return new File([new TextEncoder().encode("%PDF-1.7\n%test\n")], name, {
    type: "application/pdf",
  });
}
