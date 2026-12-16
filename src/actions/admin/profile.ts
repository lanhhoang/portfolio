import { saveProfile, saveProfileTranslation } from "../../lib/server/content/admin/profile";
import { adminForm } from "./_form";

export const profile = {
  save: adminForm(saveProfile),
  saveTranslation: adminForm(saveProfileTranslation),
};
