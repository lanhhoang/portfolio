import { defineAction } from "astro:actions";
import { requireAdmin } from "../lib/server/auth/guard";
import { experience } from "./admin/experience";
import { markdown } from "./admin/markdown";
import { media } from "./admin/media";
import { posts } from "./admin/posts";
import { profile } from "./admin/profile";
import { projects } from "./admin/projects";
import { resume } from "./admin/resume";
import { skills } from "./admin/skills";
import { tags } from "./admin/tags";
import { login } from "./auth";

/** Smallest guarded action. Keep it as the guard's canary. */
const ping = defineAction({
  accept: "form",
  handler: async (_fd, context) => {
    requireAdmin(context);
    return { ok: true as const };
  },
});

export const server = {
  auth: { login },
  admin: { ping, media, markdown, profile, experience, skills, resume, tags, projects, posts },
};
