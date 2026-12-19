import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { otpauthUri } from "../../scripts/admin-totp.ts";
import { parseTotpSecret } from "../../src/lib/server/auth/totp";

const run = promisify(execFile);

async function runScript(env: NodeJS.ProcessEnv): Promise<{ secret: string; stdout: string }> {
  const { stdout } = await run(process.execPath, ["scripts/admin-totp.ts"], { env });
  return { secret: stdout.split("\n")[0], stdout };
}

test("otpauthUri has the issuer, account and parameters", () => {
  expect(otpauthUri("JBSWY3DPEHPK3PXP", "owner@example.com")).toBe(
    "otpauth://totp/Portfolio:owner%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Portfolio&algorithm=SHA1&digits=6&period=30",
  );
});

test("the script prints a secret that parses as 20 bytes and a matching URI", async () => {
  const { secret, stdout } = await runScript({ ...process.env, ADMIN_EMAIL: "owner@example.com" });
  expect(parseTotpSecret(secret)?.length).toBe(20);
  expect(stdout).toContain(otpauthUri(secret, "owner@example.com"));
});

test("without ADMIN_EMAIL the account is admin", async () => {
  const { ADMIN_EMAIL: _, ...env } = process.env;
  const { secret, stdout } = await runScript(env);
  expect(parseTotpSecret(secret)?.length).toBe(20);
  expect(stdout).toContain(otpauthUri(secret, "admin"));
});

test("an empty ADMIN_EMAIL (the compose default) also gives admin", async () => {
  const { secret, stdout } = await runScript({ ...process.env, ADMIN_EMAIL: "" });
  expect(stdout).toContain(otpauthUri(secret, "admin"));
});
