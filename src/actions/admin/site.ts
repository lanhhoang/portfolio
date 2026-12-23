import { saveOpeningSoon } from "../../lib/server/content/admin/site";
import { adminForm } from "./_form";

export const site = {
  save: adminForm(saveOpeningSoon),
};
