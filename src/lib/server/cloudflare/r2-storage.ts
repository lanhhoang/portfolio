import { contentTypeOf, type Storage, type StoredFile } from "../storage";

/** The slice of an R2 bucket the site uses. */
export interface MediaBucket {
  put(
    key: string,
    value: Uint8Array,
    opts?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(key: string): Promise<unknown>;
}

/** Storage on an R2 bucket. Keys stay flat; reads return copies. */
export function r2Storage(bucket: MediaBucket): Storage {
  async function get(key: string): Promise<StoredFile | null> {
    const object = await bucket.get(key);
    if (!object) return null;
    const body = new Uint8Array(await object.arrayBuffer()).slice();
    const contentType = object.httpMetadata?.contentType ?? contentTypeOf(key);
    return { body, contentType };
  }
  return {
    async put(key, body, contentType) {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    get,
    async delete(key) {
      await bucket.delete(key);
    },
  };
}
