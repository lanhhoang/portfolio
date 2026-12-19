import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { contentTypeOf, type Storage } from "../storage";

/** Files under `dir`, one per key. Keys are flattened with basename so "../x" cannot escape `dir`. */
export function fsStorage(dir: string): Storage {
  const pathOf = (key: string) => join(dir, basename(key));
  return {
    async put(key, body) {
      await mkdir(dir, { recursive: true });
      await writeFile(pathOf(key), body);
    },
    async get(key) {
      try {
        const body = new Uint8Array(await readFile(pathOf(key)));
        return { body, contentType: contentTypeOf(key) };
      } catch (error) {
        if ((error as { code?: unknown }).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}
