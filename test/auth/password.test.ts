import { expect, test } from "vitest";
import {
  hashPassword,
  isPasswordHash,
  PASSWORD_ITERATIONS,
  verifyPassword,
} from "../../src/lib/server/auth/password";

test("a hashed password verifies and a wrong one does not", async () => {
  const stored = await hashPassword("correct horse battery staple", 1_000);
  expect(stored).toMatch(/^pbkdf2_sha256:1000:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/);
  expect(await verifyPassword("correct horse battery staple", stored)).toBe(true);
  expect(await verifyPassword("correct horse battery stapler", stored)).toBe(false);
});

test("hashes use the full iteration count by default, a fresh salt each time and no dollar sign", async () => {
  const a = await hashPassword("same password");
  const b = await hashPassword("same password");
  expect(a.split(":")[1]).toBe(String(PASSWORD_ITERATIONS));
  expect(a).not.toBe(b);
  expect(a).not.toContain("$");
});

test("malformed stored hashes never verify", async () => {
  const good = await hashPassword("pw", 1_000);
  const [, , salt, hash] = good.split(":");
  for (const stored of [
    "",
    "not-a-hash",
    `bcrypt:1000:${salt}:${hash}`,
    `pbkdf2_sha256:0:${salt}:${hash}`,
    `pbkdf2_sha256:abc:${salt}:${hash}`,
    `pbkdf2_sha256:100001:${salt}:${hash}`,
    `pbkdf2_sha256:1000:${salt}:${hash.slice(0, 10)}`,
    `pbkdf2_sha256:1000::${hash}`,
    `pbkdf2_sha256:1000:${salt}:${hash}:extra`,
    `pbkdf2_sha256:1000:${salt}:!!!`,
  ]) {
    expect(await verifyPassword("pw", stored), stored).toBe(false);
    expect(isPasswordHash(stored), stored).toBe(false);
  }
  expect(isPasswordHash(good)).toBe(true);
});

test("surrounding whitespace in the stored hash is ignored", async () => {
  const stored = await hashPassword("pw", 1_000);
  expect(await verifyPassword("pw", ` ${stored}\n`)).toBe(true);
});
