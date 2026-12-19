import { expect, test } from "vitest";
import { ADMIN_PASSWORD, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "../../e2e/fixtures";
import { verifyPassword } from "../../src/lib/server/auth/password";
import { parseTotpSecret } from "../../src/lib/server/auth/totp";

test("the committed e2e hash matches the e2e password", async () => {
  expect(await verifyPassword(ADMIN_PASSWORD, ADMIN_PASSWORD_HASH)).toBe(true);
  expect(await verifyPassword("something else", ADMIN_PASSWORD_HASH)).toBe(false);
});

test("the committed e2e TOTP secret is a valid 20-byte secret", () => {
  expect(parseTotpSecret(ADMIN_TOTP_SECRET)).toHaveLength(20);
});
