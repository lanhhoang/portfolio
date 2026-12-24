import type { APIRoute } from "astro";
import { publicLocalesOf } from "../lib/public/languages";
import { getDb, siteUrl } from "../lib/server/context";
import { getProfile, getSitemapData } from "../lib/server/content/public";
import { homeSitemapXml, sitemapXml } from "../lib/server/seo";

export const GET: APIRoute = async ({ locals }) => {
  const enabled = await publicLocalesOf(locals);
  let xml: string;
  if (locals.openingSoon) {
    const { locales } = await getProfile(getDb(), "en");
    xml = homeSitemapXml(
      locales.filter((l) => enabled.includes(l)),
      siteUrl(),
    );
  } else {
    xml = sitemapXml(await getSitemapData(getDb(), new Date(), enabled), siteUrl());
  }
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": locals.openingSoon ? "no-store" : "public, max-age=300",
    },
  });
};
