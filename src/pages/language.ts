import type { APIRoute } from "astro";
import { isLocale, LANGUAGE_COOKIE } from "../lib/i18n/locales";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
const MAX_BODY_BYTES = 1024;

/** The body as text, or "" once it is longer than any real one: anyone can post here. */
async function shortBody(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return "";
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Saves the language a visitor clicked. Not done in the page: Safari deletes a script's cookies after a week. */
export const POST: APIRoute = async ({ request }) => {
  const language = new URLSearchParams(await shortBody(request)).get("language");
  if (!isLocale(language)) return new Response(null, { status: 400 });
  return new Response(null, {
    status: 204,
    headers: {
      "set-cookie": `${LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`,
    },
  });
};
