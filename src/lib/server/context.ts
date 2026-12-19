import {
  CONTACT_TO,
  DATA_DIR,
  MAIL_FROM,
  RESEND_API_KEY,
  SITE_URL,
  TURNSTILE_SECRET_KEY,
  TURNSTILE_SITE_KEY,
} from "astro:env/server";
import type { Db } from "./db/client";
import { createDb } from "./node/db";
import { consoleMailer, type Mailer, resendMailer } from "./mailer";
import { fsStorage } from "./node/fs-storage";
import type { Storage } from "./storage";

// Composition root: the only module that reads astro:env and picks adapter implementations.
// The Workers phase swaps these bodies for D1/R2 bindings; callers do not change.

let db: Db | undefined;
let storage: Storage | undefined;

export function getDb(): Db {
  db ??= createDb(`file:${DATA_DIR}/portfolio.db`);
  return db;
}

export function getStorage(): Storage {
  storage ??= fsStorage(`${DATA_DIR}/uploads`);
  return storage;
}

export function siteUrl(): URL {
  return new URL(SITE_URL);
}

let mailer: Mailer | undefined;
/** Resend when both RESEND_API_KEY and MAIL_FROM are set (empty counts as unset), else the console mailer. */
export function getMailer(): Mailer {
  mailer ??=
    RESEND_API_KEY && MAIL_FROM ? resendMailer(RESEND_API_KEY, MAIL_FROM) : consoleMailer();
  return mailer;
}

export interface ContactSettings {
  to: string | null;
  /** Non-null only when both keys are set. */
  turnstile: { siteKey: string; secretKey: string } | null;
}

export function contactSettings(): ContactSettings {
  return {
    to: CONTACT_TO || null,
    turnstile:
      TURNSTILE_SITE_KEY && TURNSTILE_SECRET_KEY
        ? { siteKey: TURNSTILE_SITE_KEY, secretKey: TURNSTILE_SECRET_KEY }
        : null,
  };
}
