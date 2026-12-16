import { expect, test } from "vitest";
import { actionUrl, afterSave, createdId, formErrors, wasOk } from "../../src/lib/admin/form-state";

test("action results become page state", () => {
  const failure = { ok: false, errors: { title: "Enter a title." }, values: { title: "" } };
  expect(formErrors({ data: failure })).toEqual(failure);
  expect(formErrors({ data: { ok: true } })).toBeNull();
  expect(formErrors(undefined)).toBeNull();
  expect(formErrors({ error: { code: "UNAUTHORIZED", message: "" } })?.errors.form).toBe(
    "Your session ended. Sign in again.",
  );
  expect(formErrors({ error: { code: "INTERNAL_SERVER_ERROR", message: "x" } })?.errors.form).toBe(
    "Something went wrong. Try again.",
  );
  expect(formErrors({ error: { code: "CONTENT_TOO_LARGE", message: "x" } })?.errors.form).toBe(
    "The upload is too large (images 5 MB, PDFs 10 MB).",
  );
  expect(wasOk({ data: { ok: true } })).toBe(true);
  expect(wasOk({ data: failure })).toBe(false);
  expect(createdId({ data: { ok: true, data: { id: 7 } } })).toBe(7);
  expect(createdId({ data: { ok: true } })).toBeNull();
});

test("form actions keep the language tab and saved pages drop the action", () => {
  expect(actionUrl("?_action=admin.posts.save", { locale: "fr" })).toBe(
    "?_action=admin.posts.save&locale=fr",
  );
  expect(actionUrl("?_action=admin.posts.save")).toBe("?_action=admin.posts.save");
  const url = new URL("http://localhost/admin/posts/3?_action=admin.posts.save&locale=fr");
  expect(afterSave(url)).toBe("/admin/posts/3?locale=fr&saved=1");
  expect(afterSave(url, { locale: "en" })).toBe("/admin/posts/3?locale=en&saved=1");
});
