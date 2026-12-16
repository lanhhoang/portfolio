import {
  addProjectImage,
  createProject,
  moveProjectImage,
  removeProject,
  removeProjectImage,
  removeProjectTranslation,
  saveProject,
  saveProjectImage,
  saveProjectTranslation,
} from "../../lib/server/content/admin/projects";
import { adminForm } from "./_form";

export const projects = {
  create: adminForm(createProject),
  save: adminForm(saveProject),
  saveTranslation: adminForm(saveProjectTranslation),
  removeTranslation: adminForm(removeProjectTranslation),
  addImage: adminForm(addProjectImage),
  saveImage: adminForm(saveProjectImage),
  moveImage: adminForm(moveProjectImage),
  removeImage: adminForm(removeProjectImage),
  remove: adminForm(removeProject),
};
