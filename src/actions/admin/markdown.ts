import { ActionError, defineAction } from "astro:actions";
import { requireAdmin } from "../../lib/server/auth/guard";
import { previewMarkdown } from "../../lib/server/content/admin/media";

/** The same pipeline as saving, nothing stored; the MarkdownEditor island calls it. */
export const markdown = {
  preview: defineAction({
    accept: "form",
    handler: async (fd, context) => {
      requireAdmin(context);
      const result = previewMarkdown(fd);
      if (!result.ok) throw new ActionError({ code: "BAD_REQUEST", message: result.error });
      return { html: result.html };
    },
  }),
};
