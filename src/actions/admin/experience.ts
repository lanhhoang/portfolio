import {
  createExperience,
  moveExperience,
  removeExperience,
  saveExperience,
  saveExperienceTranslation,
} from "../../lib/server/content/admin/experience";
import { adminForm } from "./_form";

export const experience = {
  create: adminForm(createExperience),
  save: adminForm(saveExperience),
  saveTranslation: adminForm(saveExperienceTranslation),
  move: adminForm(moveExperience),
  remove: adminForm(removeExperience),
};
