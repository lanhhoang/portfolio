import { createHash } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { createR2S3 } from "../../scripts/r2-s3.mjs";

const SECRET = "secret-key-SENTINEL";
const KEY = `${"a".repeat(32)}.png`;
interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

/** A loopback S3 endpoint: records the wire request, answers from `reply`. */
async function serve(
  reply: (seen: Seen) => {
    status: number;
    body?: string | Buffer;
    location?: string;
  },
) {
  const log: Seen[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const seen = {
      method: req.method ?? "",
      url: req.url ?? "",
      headers: req.headers,
      body: Buffer.concat(chunks),
    };
    log.push(seen);
    const { status, body, location } = reply(seen);
    res.writeHead(status, location ? { location } : {}).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(() => server.close());
  const s3 = createR2S3({
    accountId: "acc",
    bucket: "portfolio-media",
    accessKeyId: "key-id",
    secretAccessKey: SECRET,
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  });
  return { s3, log, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/` };
}

const ETAG = "0123456789abcdef0123456789abcdef";
const object = (key: string) => ({ key, etag: ETAG });
const listing = (keys: string[], next?: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>portfolio-media</Name>${keys
    .map(
      (k) => `<Contents><Key>${k}</Key><ETag>&quot;${ETAG}&quot;</ETag><Size>3</Size></Contents>`,
    )
    .join("")}<IsTruncated>${next !== undefined}</IsTruncated>${
    next === undefined ? "" : `<NextContinuationToken>${next}</NextContinuationToken>`
  }</ListBucketResult>`;

test("a put is conditional, signed, and carries exact bytes and content type", async () => {
  const { s3, log } = await serve(() => ({ status: 200 }));
  expect(await s3.putIfAbsent(KEY, new Uint8Array([0, 255, 10]), "image/png")).toBe("created");
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ method: "PUT", url: `/portfolio-media/${KEY}` });
  expect(log[0].headers["if-none-match"]).toBe("*");
  expect(log[0].headers["content-type"]).toBe("image/png");
  expect(log[0].headers.authorization).toMatch(/SignedHeaders=[^,]*if-none-match/);
  expect(log[0].headers.authorization).toContain("/auto/s3/aws4_request");
  expect(log[0].headers["x-amz-content-sha256"]).toBe(
    createHash("sha256").update(log[0].body).digest("hex"),
  );
  expect([...log[0].body]).toEqual([0, 255, 10]);
});

test.each([201, 204, 302, 409])("an unexpected %i on a put is a failure", async (status) => {
  const { s3 } = await serve(() => ({ status }));
  await expect(s3.putIfAbsent(KEY, new Uint8Array([1]), "image/png")).rejects.toThrow(/r2 put/);
});

test("a redirect is never followed", async () => {
  const other = await serve(() => ({ status: 200, body: "stolen" }));
  const { s3 } = await serve(() => ({ status: 307, location: other.url }));
  await expect(s3.get(KEY)).rejects.toThrow(/r2 get/);
  expect(other.log).toEqual([]);
});

test("a 412 reports an existing object", async () => {
  const { s3 } = await serve(() => ({ status: 412, body: "<Code>PreconditionFailed</Code>" }));
  expect(await s3.putIfAbsent(KEY, new Uint8Array([1]), "image/png")).toBe("exists");
});

test("list follows continuation tokens", async () => {
  const other = `${"b".repeat(32)}.pdf`;
  const { s3, log } = await serve(({ url }) => ({
    status: 200,
    body: url.includes("continuation-token") ? listing([other]) : listing([KEY], "t+/=&amp;x"),
  }));
  expect(await s3.list()).toEqual([object(KEY), object(other)]);
  expect(new URL(log[1].url, "http://x").searchParams.get("continuation-token")).toBe("t+/=&x");
});

test("an empty bucket lists nothing", async () => {
  const { s3 } = await serve(() => ({ status: 200, body: listing([]) }));
  expect(await s3.list()).toEqual([]);
});

test.each([
  ["not a listing", "<html></html>"],
  ["truncated without a token", listing([KEY]).replace("false", "true")],
  ["contents without a key", listing([KEY]).replace(/<Key>.*<\/Key>/, "")],
  ["contents without an ETag", listing([KEY]).replace(/<ETag>.*<\/ETag>/, "")],
  ["repeated token", listing([KEY], "same")],
])("a listing that is %s is refused", async (_, body) => {
  const { s3 } = await serve(() => ({ status: 200, body }));
  await expect(s3.list()).rejects.toThrow(/r2 list/);
});

test("get returns the bytes", async () => {
  const { s3 } = await serve(() => ({ status: 200, body: Buffer.from([9, 0, 8]) }));
  expect([...(await s3.get(KEY))]).toEqual([9, 0, 8]);
});

test("failures are not retried and name only a stage and a status", async () => {
  const { s3, log } = await serve(() => ({ status: 503, body: `denied ${SECRET}` }));
  for (const [stage, call] of [
    ["r2 put", () => s3.putIfAbsent(KEY, new Uint8Array([1]), "image/png")],
    ["r2 list", () => s3.list()],
    ["r2 get", () => s3.get(KEY)],
  ] as const) {
    await expect(call()).rejects.toThrow(new Error(`${stage}: HTTP 503`));
  }
  expect(log).toHaveLength(3);
});

test("the client exposes no delete or unconditional put", async () => {
  const { s3 } = await serve(() => ({ status: 200 }));
  expect(Object.keys(s3).sort()).toEqual(["get", "list", "putIfAbsent"]);
});
