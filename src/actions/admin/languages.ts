import { savePublicLocales } from "../../lib/server/content/admin/languages";
import { adminForm } from "./_form";

export const languages = {
  save: adminForm(savePublicLocales),
};
