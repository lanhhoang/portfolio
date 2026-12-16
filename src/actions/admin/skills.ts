import {
  addSkill,
  createSkillGroup,
  moveSkill,
  moveSkillGroup,
  removeSkill,
  removeSkillGroup,
  saveSkill,
  saveSkillGroupTranslation,
} from "../../lib/server/content/admin/skills";
import { adminForm } from "./_form";

export const skills = {
  createGroup: adminForm(createSkillGroup),
  /** Names a group in one locale (the parent contract's `saveGroup` and `saveGroupTranslation` are one write). */
  saveGroup: adminForm(saveSkillGroupTranslation),
  saveGroupTranslation: adminForm(saveSkillGroupTranslation),
  moveGroup: adminForm(moveSkillGroup),
  removeGroup: adminForm(removeSkillGroup),
  addSkill: adminForm(addSkill),
  saveSkill: adminForm(saveSkill),
  moveSkill: adminForm(moveSkill),
  removeSkill: adminForm(removeSkill),
};
