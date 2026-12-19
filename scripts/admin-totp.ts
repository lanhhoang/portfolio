// Prints a new ADMIN_TOTP_SECRET, its otpauth:// URI and a terminal QR code. Usage: `pnpm admin:totp`.
import { env, stderr, stdout } from "node:process";
import { renderUnicodeCompact } from "uqr";
import { encodeBase32, TOTP_DIGITS, TOTP_PERIOD_SECONDS } from "../src/lib/server/auth/totp.ts";

const ISSUER = "Portfolio";

export function otpauthUri(secret: string, account: string): string {
  const params = new URLSearchParams({
    secret,
    issuer: ISSUER,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${ISSUER}:${encodeURIComponent(account)}?${params}`;
}

function main(): void {
  const secret = encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
  const uri = otpauthUri(secret, env.ADMIN_EMAIL || "admin");
  stdout.write(`${secret}\n${uri}\n${renderUnicodeCompact(uri)}\n`);
  stderr.write(
    `Set ADMIN_TOTP_SECRET=${secret} and scan the QR code with your authenticator app.\n`,
  );
}

if (import.meta.main) {
  try {
    main();
  } catch (error: unknown) {
    stderr.write(`admin:totp: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
