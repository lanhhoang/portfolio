import { MEDIA_KEY } from "../content/uploads";
import type { Storage } from "./storage";

/** Serves one stored file: 404 unless the key has the content-addressed shape and exists. */
export async function serveMedia(storage: Storage, key: string): Promise<Response> {
  if (!MEDIA_KEY.test(key)) return new Response(null, { status: 404 });
  const file = await storage.get(key);
  if (file === null) return new Response(null, { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (file.contentType === "application/pdf") headers["Content-Disposition"] = "inline";
  return new Response(new Blob([file.body.slice()], { type: file.contentType }), { headers });
}
