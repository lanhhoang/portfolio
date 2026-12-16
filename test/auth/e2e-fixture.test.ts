import { expect, test } from "vitest";
import { ADMIN_PASSWORD, ADMIN_PASSWORD_HASH } from "../../e2e/fixtures";
import { verifyPassword } from "../../src/lib/server/auth/password";

test("the committed e2e hash matches the e2e password", async () => {
  expect(await verifyPassword(ADMIN_PASSWORD, ADMIN_PASSWORD_HASH)).toBe(true);
  expect(await verifyPassword("something else", ADMIN_PASSWORD_HASH)).toBe(false);
});
