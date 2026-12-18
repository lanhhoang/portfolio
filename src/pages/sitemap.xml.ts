import type { APIRoute } from "astro";
import { getDb, siteUrl } from "../lib/server/context";
import { getSitemapData } from "../lib/server/content/public";
import { sitemapXml } from "../lib/server/seo";

export const GET: APIRoute = async () => {
  const xml = sitemapXml(await getSitemapData(getDb(), new Date()), siteUrl());
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
};
