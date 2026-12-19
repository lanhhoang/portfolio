export interface StoredFile {
  body: Uint8Array;
  contentType: string;
}

export interface Storage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
};

/** Content type from the key's extension (case-insensitive), else application/octet-stream. */
export function contentTypeOf(key: string): string {
  const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  return CONTENT_TYPES[ext] ?? "application/octet-stream";
}

/** In-memory storage for tests. Copies bytes in and out so callers cannot mutate stored files. */
export function memoryStorage(): Storage {
  const files = new Map<string, StoredFile>();
  return {
    async put(key, body, contentType) {
      files.set(key, { body: body.slice(), contentType });
    },
    async get(key) {
      const file = files.get(key);
      return file ? { body: file.body.slice(), contentType: file.contentType } : null;
    },
    async delete(key) {
      files.delete(key);
    },
  };
}
