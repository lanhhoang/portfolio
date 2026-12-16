import { createTag, removeTag, saveTagTranslation } from "../../lib/server/content/admin/tags";
import { adminForm } from "./_form";

export const tags = {
  create: adminForm(createTag),
  saveTranslation: adminForm(saveTagTranslation),
  remove: adminForm(removeTag),
};
