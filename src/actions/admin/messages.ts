import {
  removeMessage,
  retryMessage,
  setMessageReadState,
} from "../../lib/server/content/admin/messages";
import { contactSettings, getMailer } from "../../lib/server/context";
import { adminForm } from "./_form";

/** Every action is guarded by `adminForm` (requireAdmin first) and by the middleware's `admin.` prefix rule. */
export const messages = {
  setReadState: adminForm(setMessageReadState),
  retry: adminForm((deps, fd) =>
    retryMessage({ db: deps.db, mailer: getMailer(), to: contactSettings().to, now: deps.now }, fd),
  ),
  remove: adminForm(removeMessage),
};
