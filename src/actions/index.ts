import { defineAction } from "astro:actions";
import { requireAdmin } from "../lib/server/auth/guard";
import { experience } from "./admin/experience";
import { languages } from "./admin/languages";
import { markdown } from "./admin/markdown";
import { messages } from "./admin/messages";
import { media } from "./admin/media";
import { posts } from "./admin/posts";
import { profile } from "./admin/profile";
import { projects } from "./admin/projects";
import { resume } from "./admin/resume";
import { site } from "./admin/site";
import { skills } from "./admin/skills";
import { tags } from "./admin/tags";
import { login } from "./auth";
import { contact } from "./contact";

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
  contact,
  admin: {
    ping,
    media,
    markdown,
    profile,
    experience,
    skills,
    resume,
    tags,
    projects,
    posts,
    messages,
    languages,
    site,
  },
};
