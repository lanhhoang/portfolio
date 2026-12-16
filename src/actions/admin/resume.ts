import { removeResumePdf, saveResumeTranslation } from "../../lib/server/content/admin/resume";
import { adminForm } from "./_form";

export const resume = {
  saveTranslation: adminForm(saveResumeTranslation),
  removePdf: adminForm(removeResumePdf),
};
