import { defineAction } from "astro:actions";
import { requireAdmin } from "../../lib/server/auth/guard";
import type { AdminDeps } from "../../lib/server/content/admin/shared";
import { getDb, getStorage } from "../../lib/server/context";
import type { FormResult } from "../../lib/server/forms";

/** Dependencies for one admin write: the real database and storage, the current time. */
export function adminDeps(): AdminDeps {
  return { db: getDb(), storage: getStorage(), now: new Date() };
}

/**
 * A guarded form action: `requireAdmin` first (the middleware is the first guard), then the
 * domain function, whose `FormResult` goes back to the page unchanged.
 */
export function adminForm<T = undefined>(
  run: (deps: AdminDeps, fd: FormData) => Promise<FormResult<T>>,
) {
  return defineAction({
    accept: "form",
    handler: async (fd, context): Promise<FormResult<T>> => {
      requireAdmin(context);
      return run(adminDeps(), fd);
    },
  });
}
