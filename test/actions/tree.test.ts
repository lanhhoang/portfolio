import { expect, test } from "vitest";
import { server } from "../../src/actions";

type Action = { orThrow: (this: unknown, input: FormData) => Promise<unknown> };

/** Every action under `node` with its dotted name (a defined action is a function). */
function leaves(node: object, prefix: string): [string, Action][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "function"
      ? [[`${prefix}.${key}`, value as unknown as Action] as [string, Action]]
      : leaves(value, `${prefix}.${key}`),
  );
}
const names = (node: object, prefix: string) => leaves(node, prefix).map(([name]) => name);

test("the admin action tree has exactly the parent contract's names", () => {
  expect(names(server.admin, "admin").sort()).toEqual(
    [
      "ping",
      "profile.save",
      "profile.saveTranslation",
      "experience.create",
      "experience.save",
      "experience.saveTranslation",
      "experience.move",
      "experience.remove",
      "skills.createGroup",
      "skills.saveGroup",
      "skills.saveGroupTranslation",
      "skills.moveGroup",
      "skills.removeGroup",
      "skills.addSkill",
      "skills.saveSkill",
      "skills.moveSkill",
      "skills.removeSkill",
      "resume.saveTranslation",
      "resume.removePdf",
      "tags.create",
      "tags.saveTranslation",
      "tags.remove",
      "projects.create",
      "projects.save",
      "projects.saveTranslation",
      "projects.removeTranslation",
      "projects.addImage",
      "projects.saveImage",
      "projects.moveImage",
      "projects.removeImage",
      "projects.remove",
      "posts.create",
      "posts.save",
      "posts.saveTranslation",
      "posts.removeTranslation",
      "posts.remove",
      "messages.setReadState",
      "messages.retry",
      "messages.remove",
      "media.upload",
      "markdown.preview",
      "languages.save",
      "site.save",
    ]
      .map((name) => `admin.${name}`)
      .sort(),
  );
});

test("every admin action refuses a request without a session", async () => {
  const anonymous = { locals: { adminSessionId: null } };
  for (const [name, action] of leaves(server.admin, "admin")) {
    await expect(action.orThrow.call(anonymous, new FormData()), name).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  }
});
