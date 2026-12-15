import type { APIRoute } from "astro";
import { getDb } from "../lib/server/context";
import { databaseReady } from "../lib/server/db/client";

const headers = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
};

/** 200 once the database opens and the migrated schema answers; 503 otherwise. */
export const GET: APIRoute = async () => {
  let ready = false;
  try {
    ready = await databaseReady(getDb());
  } catch {
    // getDb() throws when the database file cannot be opened.
  }
  return ready
    ? new Response("ok", { headers })
    : new Response("database unavailable", { status: 503, headers });
};
