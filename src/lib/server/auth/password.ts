import { fromBase64Url, timingSafeEqual, toBase64Url } from "../crypto.ts";

/** Workers caps PBKDF2 at 100 000 iterations (spec §10). */
export const PASSWORD_ITERATIONS = 100_000;
const PREFIX = "pbkdf2_sha256";
const SALT_BYTES = 16;
const HASH_BITS = 256;

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** "pbkdf2_sha256:<iterations>:<salt b64url>:<hash b64url>"; no "$", so compose .env files keep it intact. */
export async function hashPassword(
  password: string,
  iterations: number = PASSWORD_ITERATIONS,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, iterations);
  return `${PREFIX}:${iterations}:${toBase64Url(salt)}:${toBase64Url(hash)}`;
}

interface ParsedHash {
  iterations: number;
  salt: Uint8Array;
  expected: Uint8Array;
}

function parseHash(stored: string): ParsedHash | null {
  const parts = stored.trim().split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PASSWORD_ITERATIONS) {
    return null;
  }
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = fromBase64Url(parts[2]);
    expected = fromBase64Url(parts[3]);
  } catch {
    return null;
  }
  if (salt.length === 0 || expected.length !== HASH_BITS / 8) return null;
  return { iterations, salt, expected };
}

/** True when `stored` is a hash this module can verify against. */
export function isPasswordHash(stored: string): boolean {
  return parseHash(stored) !== null;
}

/** Constant-time compare; false for any malformed stored value. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  return timingSafeEqual(await derive(password, parsed.salt, parsed.iterations), parsed.expected);
}
