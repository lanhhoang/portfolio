import { expect, test } from "vitest";
import {
  encodeBase32,
  matchTotpStep,
  parseTotpSecret,
  totpCode,
  totpStep,
} from "../../src/lib/server/auth/totp";

const RFC_SECRET = new TextEncoder().encode("12345678901234567890");

test("totpCode matches the RFC 6238 SHA-1 vectors", async () => {
  for (const [seconds, code] of [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ] as const) {
    expect(await totpCode(RFC_SECRET, totpStep(new Date(seconds * 1000)), 8)).toBe(code);
  }
  expect(await totpCode(RFC_SECRET, totpStep(new Date(59_000)))).toBe("287082");
});

test("matchTotpStep accepts ±1 step and rejects ±2", async () => {
  const now = new Date(1_700_000_000_000);
  const step = totpStep(now);
  for (const offset of [-1, 0, 1]) {
    const code = await totpCode(RFC_SECRET, step + offset);
    expect(await matchTotpStep(RFC_SECRET, code, now)).toBe(step + offset);
  }
  for (const offset of [-2, 2]) {
    const code = await totpCode(RFC_SECRET, step + offset);
    const nearby = await Promise.all([-1, 0, 1].map((d) => totpCode(RFC_SECRET, step + d)));
    if (nearby.includes(code)) continue; // astronomically unlikely collision
    expect(await matchTotpStep(RFC_SECRET, code, now)).toBeNull();
  }
});

test("matchTotpStep rejects non-6-digit input", async () => {
  const now = new Date(1_700_000_000_000);
  for (const code of ["", "12345", "1234567", "12a456", " 123456", "１２３４５６"]) {
    expect(await matchTotpStep(RFC_SECRET, code, now)).toBeNull();
  }
});

test("parseTotpSecret round-trips encodeBase32 and tolerates case, spaces and padding", () => {
  const encoded = encodeBase32(RFC_SECRET);
  expect(encoded).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  expect(parseTotpSecret(encoded)).toEqual(RFC_SECRET);
  const messy = `${encoded.toLowerCase().replace(/(.{4})/g, "$1 ")}====`;
  expect(parseTotpSecret(messy)).toEqual(RFC_SECRET);
  const random = crypto.getRandomValues(new Uint8Array(20));
  expect(parseTotpSecret(encodeBase32(random))).toEqual(random);
});

test("parseTotpSecret rejects unset, empty, invalid and short secrets", () => {
  for (const value of [
    undefined,
    "",
    "   ",
    "not base32!",
    "0189",
    "ı".repeat(32), // upper-cases to I outside ASCII
    "ſ".repeat(32), // upper-cases to S outside ASCII
    encodeBase32(new Uint8Array(15)),
  ]) {
    expect(parseTotpSecret(value)).toBeNull();
  }
  expect(parseTotpSecret(encodeBase32(new Uint8Array(16)))).toEqual(new Uint8Array(16));
});

test("parseTotpSecret rejects a truncated secret instead of decoding a shorter one", () => {
  // Dropping the last "Q" leaves "J" (01001) whose low 3 bits are non-zero padding.
  expect(parseTotpSecret(encodeBase32(RFC_SECRET).slice(0, -1))).toBeNull();
  expect(parseTotpSecret("A".repeat(27))).toBeNull(); // length 27 is not a Base32 length
  for (const length of [16, 17, 18, 19, 21, 22, 23, 24, 25]) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    expect(parseTotpSecret(encodeBase32(bytes))).toEqual(bytes);
  }
});
