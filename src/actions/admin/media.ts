import { uploadMedia } from "../../lib/server/content/admin/media";
import { adminForm } from "./_form";

/** For islands that upload without a page form; returns `{ key }`. */
export const media = { upload: adminForm(uploadMedia) };
