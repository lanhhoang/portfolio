import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { siteSettings } from "../db/schema";

/**
 * Whether visitors see only the opening page. No row means off. A failed query throws: the caller
 * must not mistake "cannot be read" for "off", or an error would publish the site.
 */
export async function getOpeningSoon(db: Db): Promise<boolean> {
  const [row] = await db
    .select({ openingSoon: siteSettings.openingSoon })
    .from(siteSettings)
    .where(eq(siteSettings.id, 1));
  return row?.openingSoon ?? false;
}
