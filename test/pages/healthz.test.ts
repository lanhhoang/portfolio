import type { APIContext } from "astro";
import { expect, test, vi } from "vitest";
import type { Db } from "../../src/lib/server/db/client";
import { createDb } from "../../src/lib/server/node/db";
import { createTestDb } from "../helpers/db";

const getDb = vi.hoisted(() => vi.fn<() => Db>());
vi.mock("../../src/lib/server/context", () => ({ getDb }));

const { GET } = await import("../../src/pages/healthz");

test("healthz answers ok once the migrated database answers", async () => {
  const db = await createTestDb();
  getDb.mockImplementation(() => db);
  const response = await GET({} as APIContext);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("healthz answers 503 before migrations", async () => {
  const db = createDb(":memory:");
  getDb.mockImplementation(() => db);
  expect((await GET({} as APIContext)).status).toBe(503);
});

test("healthz answers 503 when the database cannot open", async () => {
  getDb.mockImplementation(() => {
    throw new Error("ConnectionFailed");
  });
  const response = await GET({} as APIContext);
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("database unavailable");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
