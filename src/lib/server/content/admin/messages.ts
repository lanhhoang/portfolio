import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "astro/zod";
import type { Db } from "../../db/client";
import { contactMessages, READ_STATES } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { type ContactDeps, retryDelivery } from "../contact";
import { type AdminDeps, type Failure, idField } from "./shared";

export const MESSAGE_FILTERS = ["inbox", "unread", "read", "archived", "failed"] as const;
export type MessageFilter = (typeof MESSAGE_FILTERS)[number];
export const MESSAGE_LIST_LIMIT = 200;

export type ContactMessage = typeof contactMessages.$inferSelect;
export type ReadState = ContactMessage["readState"];
export type MessageSummary = Pick<
  ContactMessage,
  "id" | "name" | "email" | "subject" | "locale" | "readState" | "deliveryState" | "createdAt"
>;

/** "inbox" = unread + read; "failed" = failed delivery in any read state; newest first. */
export async function listMessages(db: Db, filter: MessageFilter): Promise<MessageSummary[]> {
  const where: SQL =
    filter === "inbox"
      ? inArray(contactMessages.readState, ["unread", "read"])
      : filter === "failed"
        ? eq(contactMessages.deliveryState, "failed")
        : eq(contactMessages.readState, filter);
  return db
    .select({
      id: contactMessages.id,
      name: contactMessages.name,
      email: contactMessages.email,
      subject: contactMessages.subject,
      locale: contactMessages.locale,
      readState: contactMessages.readState,
      deliveryState: contactMessages.deliveryState,
      createdAt: contactMessages.createdAt,
    })
    .from(contactMessages)
    .where(where)
    .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
    .limit(MESSAGE_LIST_LIMIT);
}

export async function getMessage(db: Db, id: number): Promise<ContactMessage | null> {
  const [row] = await db.select().from(contactMessages).where(eq(contactMessages.id, id));
  return row ?? null;
}

/** Opening a message marks it read; archived and read messages are left alone. */
export async function markOpened(db: Db, id: number): Promise<void> {
  await db
    .update(contactMessages)
    .set({ readState: "read" })
    .where(and(eq(contactMessages.id, id), eq(contactMessages.readState, "unread")));
}

export async function setReadState(db: Db, id: number, readState: ReadState): Promise<boolean> {
  const rows = await db
    .update(contactMessages)
    .set({ readState })
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return rows.length > 0;
}

export async function deleteMessage(db: Db, id: number): Promise<boolean> {
  const rows = await db
    .delete(contactMessages)
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return rows.length > 0;
}

/** Unread messages and failed deliveries, all read states (the dashboard in Phase 4 counts failures that are not archived). */
export async function messageCounts(db: Db): Promise<{ unread: number; failed: number }> {
  const [unread] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.readState, "unread"));
  const [failed] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.deliveryState, "failed"));
  return { unread: unread?.n ?? 0, failed: failed?.n ?? 0 };
}

// --- form functions behind the guarded actions (each takes the same (deps, FormData) shape as Phase 4) ---

// `Failure` (not `FormResult`) so it is assignable to `FormResult<{ state }>` in `retryMessage`.
const NOT_FOUND: Failure = { ok: false, errors: { form: "Message not found" }, values: {} };

export async function setMessageReadState(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(z.object({ id: idField, readState: z.enum(READ_STATES) }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  return (await setReadState(deps.db, parsed.data.id, parsed.data.readState))
    ? { ok: true }
    : NOT_FOUND;
}

export async function retryMessage(
  deps: ContactDeps,
  fd: FormData,
): Promise<FormResult<{ state: "delivered" | "failed" }>> {
  const parsed = parseForm(z.object({ id: idField }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  if (!(await getMessage(deps.db, parsed.data.id))) return NOT_FOUND;
  return { ok: true, data: { state: await retryDelivery(deps, parsed.data.id) } };
}

export async function removeMessage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(z.object({ id: idField }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  return (await deleteMessage(deps.db, parsed.data.id)) ? { ok: true } : NOT_FOUND;
}
