import { sha256Hex } from "../server/crypto";

export type UploadKind = "image" | "pdf";
export const MEDIA_KEY = /^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/;
type Ext = "jpg" | "png" | "webp" | "avif" | "pdf";
export type UploadCheck =
  { ok: true; ext: Ext; contentType: string; bytes: Uint8Array } | { ok: false; error: string };

const MB = 1024 * 1024;
const LIMITS: Record<UploadKind, { max: number; label: string; accepts: string }> = {
  image: { max: 5 * MB, label: "5 MB", accepts: "JPEG, PNG, WebP or AVIF" },
  pdf: { max: 10 * MB, label: "10 MB", accepts: "PDF" },
};
const CONTENT_TYPES: Record<Ext, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
};

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((b, i) => bytes[offset + i] === b);
}
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

/** Identifies the file type from its first bytes; null when not one of the allowed types. */
function sniff(bytes: Uint8Array): Ext | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "webp";
  if (
    startsWith(bytes, ascii("ftyp"), 4) &&
    (startsWith(bytes, ascii("avif"), 8) || startsWith(bytes, ascii("avis"), 8))
  )
    return "avif";
  if (startsWith(bytes, ascii("%PDF-"))) return "pdf";
  return null;
}

export async function validateUpload(file: File, kind: UploadKind): Promise<UploadCheck> {
  const limit = LIMITS[kind];
  if (file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > limit.max) return { ok: false, error: `File is larger than ${limit.label}.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniff(bytes);
  const allowed = ext !== null && (kind === "pdf" ? ext === "pdf" : ext !== "pdf");
  if (!allowed) return { ok: false, error: `File must be ${limit.accepts}.` };
  return { ok: true, ext, contentType: CONTENT_TYPES[ext], bytes };
}

export async function contentKey(bytes: Uint8Array, ext: string): Promise<string> {
  return `${(await sha256Hex(bytes)).slice(0, 32)}.${ext}`;
}
