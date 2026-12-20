// Plain values so scripts/e2e-cloudflare.mjs can import them under Node without the app source.
export const ADMIN_EMAIL = "owner@example.test";
export const ADMIN_PASSWORD = "e2e-test-password";
/** `hashPassword("e2e-test-password")`, generated once with `pnpm admin:hash`. Committed on purpose: test-only. */
export const ADMIN_PASSWORD_HASH =
  "pbkdf2_sha256:100000:gQbjn1jgsdR7IqokVbYSvQ:JLMxzCTOoMT3OF4e4eRx_vLoZl9dvHrQihdLNrUVQIg";
/** 20 random bytes in Base32, generated once with `pnpm admin:totp`. Committed on purpose: test-only. */
export const ADMIN_TOTP_SECRET = "QQ5ODHW6HQAPX74LSPWT3JIXJZ4C637A";
