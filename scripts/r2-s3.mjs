// R2 through its S3 API for `push:cf`, signed by aws4fetch. The only write is a conditional create:
// R2 evaluates `If-None-Match: *` atomically, so an existing object is never overwritten. The key
// pair can overwrite and delete; this client cannot. Errors carry a stage and a status only.
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

const TIMEOUT_MS = 120_000;
/** @type {Record<string, string>} */
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * @param {string} xml
 * @param {string} tag
 */
function element(xml, tag) {
  return new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1];
}

/**
 * @param {{ accountId: string, bucket: string, accessKeyId: string, secretAccessKey: string, endpoint?: string }} options
 */
export function createR2S3({
  accountId,
  bucket,
  accessKeyId,
  secretAccessKey,
  endpoint = `https://${accountId}.r2.cloudflarestorage.com`,
}) {
  // No retries: the owner inspects a failed push and reruns it whole.
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "auto",
    retries: 0,
  });

  /**
   * @param {string} stage
   * @param {string} path
   * @param {RequestInit} init
   * @param {number[]} statuses
   */
  async function request(stage, path, init, statuses) {
    let status;
    let bytes;
    try {
      const response = await client.fetch(`${endpoint}/${bucket}${path}`, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      throw new Error(`${stage}: request failed or timed out`);
    }
    if (!statuses.includes(status)) throw new Error(`${stage}: HTTP ${status}`);
    return { status, bytes };
  }

  return {
    /** Every object in the bucket. @returns {Promise<{ key: string, etag: string }[]>} */
    async list() {
      const objects = [];
      const tokens = new Set();
      let token;
      for (;;) {
        const query = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
        if (token !== undefined) query.set("continuation-token", token);
        const { bytes } = await request("r2 list", `?${query}`, {}, [200]);
        const xml = Buffer.from(bytes).toString("utf8");
        const truncated = element(xml, "IsTruncated");
        if (!xml.includes("<ListBucketResult") || !/^(true|false)$/.test(truncated ?? ""))
          throw new Error("r2 list: unexpected response shape");
        for (const [, entry] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
          const key = element(entry, "Key");
          const etag = element(entry, "ETag")?.replaceAll(/&quot;|"/g, "");
          if (!key || !etag) throw new Error("r2 list: object without a key or ETag");
          objects.push({ key, etag });
        }
        if (truncated === "false") return objects;
        token = element(xml, "NextContinuationToken")?.replace(
          /&(amp|lt|gt|quot|apos);/g,
          (_, name) => ENTITIES[name],
        );
        if (!token || tokens.has(token)) throw new Error("r2 list: missing or repeated token");
        tokens.add(token);
      }
    },

    /** @param {string} key */
    async get(key) {
      return (await request("r2 get", `/${key}`, {}, [200])).bytes;
    },

    /**
     * Creates the object unless the key exists.
     * @param {string} key
     * @param {Uint8Array<ArrayBuffer>} body
     * @param {string} contentType
     * @returns {Promise<"created" | "exists">}
     */
    async putIfAbsent(key, body, contentType) {
      const headers = {
        "if-none-match": "*",
        "content-type": contentType,
        "x-amz-content-sha256": createHash("sha256").update(body).digest("hex"),
      };
      const init = { method: "PUT", headers, body };
      const { status } = await request("r2 put", `/${key}`, init, [200, 412]);
      return status === 412 ? "exists" : "created";
    },
  };
}
