import type { APIRoute } from "astro";
import { isLocale } from "../../lib/i18n/locales";
import { getDb, getStorage } from "../../lib/server/context";
import { resumePdfResponse } from "../../lib/server/resume-pdf";

export const GET: APIRoute = ({ params }) => {
  const { locale } = params;
  if (!isLocale(locale)) return new Response(null, { status: 404 });
  return resumePdfResponse(getDb(), getStorage(), locale);
};
