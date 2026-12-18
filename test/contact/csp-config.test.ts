import { expect, test } from "vitest";
import config from "../../astro.config.mjs";

const TURNSTILE = "https://challenges.cloudflare.com";

test("the content security policy allows Turnstile scripts and frames and keeps 'self'", () => {
  const csp = config.security?.csp;
  if (!csp || typeof csp === "boolean") throw new Error("security.csp must be an object");
  expect(csp.scriptDirective?.resources).toEqual(expect.arrayContaining(["'self'", TURNSTILE]));
  expect(csp.directives).toContain(`frame-src ${TURNSTILE}`);
});

test("the server never trusts X-Forwarded-* headers", () => {
  expect(config.security?.allowedDomains).toBeUndefined();
});
