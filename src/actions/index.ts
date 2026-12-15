import { defineAction } from "astro:actions";
import { requireAdmin } from "../lib/server/auth/guard";
import { login } from "./auth";

/** Smallest guarded action. Phase 4 adds the real admin tree next to it; keep it as the guard's canary. */
const ping = defineAction({
  accept: "form",
  handler: async (_fd, context) => {
    requireAdmin(context);
    return { ok: true as const };
  },
});

export const server = {
  auth: { login },
  admin: { ping },
};
