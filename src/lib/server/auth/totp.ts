import { timingSafeEqual } from "../crypto.ts";

/** RFC 6238 TOTP: HMAC-SHA1, 6 digits, 30 s steps from T0 = 0. */
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
const MIN_SECRET_BYTES = 16;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const CODE_PATTERN = new RegExp(`^[0-9]{${TOTP_DIGITS}}$`);
const encoder = new TextEncoder();

/** RFC 4648 Base32, upper case, no padding. */
export function encodeBase32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** Decodes a Base32 secret, ignoring case, whitespace and `=`; null when unset, invalid, non-canonical or < 16 bytes. */
export function parseTotpSecret(value: string | undefined): Uint8Array | null {
  if (value === undefined) return null;
  const text = value.replace(/[\s=]/g, "");
  // Check before upper-casing: toUpperCase maps some non-ASCII letters (ı, ſ) into the alphabet.
  if (!/^[A-Za-z2-7]*$/.test(text)) return null;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text.toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(ch);
    if (index === -1) return null;
    buffer = ((buffer << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  // Canonical Base32 leaves under 5 zero bits; anything else is a truncated or mangled paste.
  if (bits >= 5 || (buffer & ((1 << bits) - 1)) !== 0) return null;
  return out.length >= MIN_SECRET_BYTES ? Uint8Array.from(out) : null;
}

export function totpStep(now: Date): number {
  return Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SECONDS);
}

/** RFC 4226 HOTP over the step counter, zero-padded to `digits`. */
export async function totpCode(
  secret: Uint8Array,
  step: number,
  digits = TOTP_DIGITS,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    secret as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const offset = mac[19] & 0x0f;
  const value =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(value % 10 ** digits).padStart(digits, "0");
}

/** The matched step among now-1, now, now+1, else null. Checks all three without an early exit. */
export async function matchTotpStep(
  secret: Uint8Array,
  code: string,
  now: Date,
): Promise<number | null> {
  if (!CODE_PATTERN.test(code)) return null;
  const given = encoder.encode(code);
  const current = totpStep(now);
  const steps = [current - 1, current, current + 1];
  const codes = await Promise.all(steps.map((step) => totpCode(secret, step)));
  let matched: number | null = null;
  for (let i = 0; i < steps.length; i++) {
    if (timingSafeEqual(encoder.encode(codes[i]), given) && matched === null) matched = steps[i];
  }
  return matched;
}
