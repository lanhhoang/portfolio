import {
  createPost,
  removePost,
  removePostTranslation,
  savePost,
  savePostTranslation,
} from "../../lib/server/content/admin/posts";
import { adminForm } from "./_form";

export const posts = {
  create: adminForm(createPost),
  save: adminForm(savePost),
  saveTranslation: adminForm(savePostTranslation),
  removeTranslation: adminForm(removePostTranslation),
  remove: adminForm(removePost),
};
