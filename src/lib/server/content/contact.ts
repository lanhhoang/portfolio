import { and, count, eq, gt, or, type SQL, sql } from "drizzle-orm";
import type { Locale } from "../../i18n/locales";
import type { Db } from "../db/client";
import { contactMessages } from "../db/schema";
import type { Mailer } from "../mailer";

export const CONTACT_MAX_PER_HOUR = 3;
const HOUR_MS = 60 * 60 * 1000;
const ERROR_MAX = 200;
/** A pending message whose last attempt started this long ago is treated as stuck: it shows as failed and can be retried. */
export const DELIVERY_STALE_MS = 10 * 60 * 1000;
export type DeliveryOutcome = "delivered" | "failed" | "pending";

export interface ContactDeps {
  db: Db;
  mailer: Mailer;
  to: string | null;
  now: Date;
}

export interface ContactInput {
  name: string;
  email: string;
  subject: string;
  body: string;
  locale: Locale;
  ipHash: string;
}

type MessageRow = typeof contactMessages.$inferSelect;

/** Saves first, notifies second: a failing mailer never loses the message. */
export async function submitContact(
  deps: ContactDeps,
  input: ContactInput,
): Promise<{ ok: true; id: number } | { ok: false; reason: "rate-limited" }> {
  const since = new Date(deps.now.getTime() - HOUR_MS);
  const [recent] = await deps.db
    .select({ n: count() })
    .from(contactMessages)
    .where(and(eq(contactMessages.ipHash, input.ipHash), gt(contactMessages.createdAt, since)));
  if ((recent?.n ?? 0) >= CONTACT_MAX_PER_HOUR) return { ok: false, reason: "rate-limited" };

  const [row] = await deps.db
    .insert(contactMessages)
    .values({ ...input, createdAt: deps.now, attemptedAt: deps.now })
    .returning();
  if (!row) throw new Error("contact message insert returned no row");
  try {
    await deliver(deps, row);
  } catch (error) {
    // The message is saved; a failure to record the outcome must not make the visitor send it again.
    console.error(`contact message ${row.id}: could not record delivery: ${safeError(error)}`);
  }
  return { ok: true, id: row.id };
}

/** Failed, or pending with no attempt started in the last DELIVERY_STALE_MS (the process died mid-delivery). */
export function needsDelivery(now: Date): SQL {
  const cutoff = now.getTime() - DELIVERY_STALE_MS;
  return or(
    eq(contactMessages.deliveryState, "failed"),
    and(
      eq(contactMessages.deliveryState, "pending"),
      sql`coalesce(${contactMessages.attemptedAt}, ${contactMessages.createdAt}) <= ${cutoff}`,
    ),
  ) as SQL;
}

/**
 * Sends a failed or stuck message again. A delivered message is not sent twice, and an attempt
 * already in progress is left alone ("pending"): the row is claimed before sending, so a double
 * click or two tabs send one email. Throws when the id is unknown.
 */
export async function retryDelivery(deps: ContactDeps, id: number): Promise<DeliveryOutcome> {
  const [row] = await deps.db.select().from(contactMessages).where(eq(contactMessages.id, id));
  if (!row) throw new Error(`contact message ${id} not found`);
  if (row.deliveryState === "delivered") return "delivered";
  const claimed = await deps.db
    .update(contactMessages)
    .set({ deliveryState: "pending", attemptedAt: deps.now })
    .where(and(eq(contactMessages.id, id), needsDelivery(deps.now)))
    .returning({ id: contactMessages.id });
  if (claimed.length === 0) return "pending";
  return deliver(deps, row);
}

async function deliver(deps: ContactDeps, row: MessageRow): Promise<"delivered" | "failed"> {
  if (!deps.to) return markFailed(deps.db, row.id, "CONTACT_TO is not set");
  try {
    await deps.mailer.send({
      to: deps.to,
      subject: `[Portfolio] ${oneLine(row.subject)}`,
      text: `From: ${oneLine(row.name)} <${row.email}>\nLocale: ${row.locale}\n\n${row.body}`,
      replyTo: row.email,
    });
  } catch (error) {
    return markFailed(deps.db, row.id, safeError(error));
  }
  await deps.db
    .update(contactMessages)
    .set({ deliveryState: "delivered", deliveredAt: deps.now, lastError: null })
    .where(eq(contactMessages.id, row.id));
  return "delivered";
}

async function markFailed(db: Db, id: number, lastError: string): Promise<"failed"> {
  console.warn(`contact message ${id}: delivery failed: ${lastError}`);
  await db
    .update(contactMessages)
    .set({ deliveryState: "failed", lastError })
    .where(eq(contactMessages.id, id));
  return "failed";
}

/** Header-bound fields never carry line breaks into the email. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Error class and message only, capped; never the mail body. */
export function safeError(error: unknown): string {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : `Unknown error: ${String(error)}`;
  return text.slice(0, ERROR_MAX);
}
