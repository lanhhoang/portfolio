import { describe, expect, test } from "vitest";
import {
  fromBase64Url,
  hashIp,
  randomToken,
  sha256Hex,
  timingSafeEqual,
  toBase64Url,
} from "../../src/lib/server/crypto";

describe("crypto helpers", () => {
  test("sha256Hex matches the known digest for strings and bytes", async () => {
    const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(await sha256Hex("abc")).toBe(abc);
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(abc);
  });

  test("base64url round-trips without padding or unsafe characters", () => {
    const bytes = Uint8Array.from([251, 255, 191, 0, 1, 2, 3]);
    const text = toBase64Url(bytes);
    expect(text).toBe("-_-_AAECAw");
    expect(fromBase64Url(text)).toEqual(bytes);
  });

  test("randomToken is base64url of the requested size and unique", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fromBase64Url(a)).toHaveLength(32);
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(randomToken()).not.toBe(a);
  });

  test("timingSafeEqual compares bytes", () => {
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 2))).toBe(true);
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 3))).toBe(false);
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3))).toBe(false);
  });

  test("hashIp prefixes the address before hashing", async () => {
    expect(await hashIp("127.0.0.1")).toBe(await sha256Hex("ip:127.0.0.1"));
    expect(await hashIp("127.0.0.1")).not.toBe(await sha256Hex("127.0.0.1"));
  });
});
