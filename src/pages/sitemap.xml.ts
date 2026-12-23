import type { APIRoute } from "astro";
import { getDb, siteUrl } from "../lib/server/context";
import { getProfile, getSitemapData } from "../lib/server/content/public";
import { homeSitemapXml, sitemapXml } from "../lib/server/seo";

export const GET: APIRoute = async ({ locals }) => {
  const xml = locals.openingSoon
    ? homeSitemapXml((await getProfile(getDb(), "en")).locales, siteUrl())
    : sitemapXml(await getSitemapData(getDb(), new Date()), siteUrl());
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": locals.openingSoon ? "no-store" : "public, max-age=300",
    },
  });
};
