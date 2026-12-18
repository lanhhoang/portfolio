import { defineAction } from "astro:actions";
import { isLocale } from "../lib/i18n/locales";
import { handleContactForm } from "../lib/server/content/contact-form";
import { contactSettings, getDb, getMailer } from "../lib/server/context";

/** Public (no `admin.` prefix, so the middleware lets it through). Spam controls live in `handleContactForm`. */
export const contact = {
  send: defineAction({
    accept: "form",
    handler: async (formData, context) => {
      const field = formData.get("locale");
      const locale = isLocale(field) ? field : "en";
      const settings = contactSettings();
      return handleContactForm(
        {
          db: getDb(),
          mailer: getMailer(),
          to: settings.to,
          now: new Date(),
          ip: context.clientAddress,
          turnstileSecret: settings.turnstile?.secretKey ?? null,
        },
        formData,
        locale,
      );
    },
  }),
};
