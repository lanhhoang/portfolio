import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const LOCALE_VALUES = ["en", "fr", "vi"] as const;
export const STATES = ["draft", "scheduled", "published"] as const;
export type PublicationState = (typeof STATES)[number];
export const READ_STATES = ["unread", "read", "archived"] as const;
export const DELIVERY_STATES = ["pending", "delivered", "failed"] as const;

const id = () => integer().primaryKey({ autoIncrement: true });
const timestamp = () => integer({ mode: "timestamp_ms" });
const locale = () => text({ enum: LOCALE_VALUES }).notNull();
const state = () => text({ enum: STATES }).notNull().default("draft");

// Projects

export const projects = sqliteTable("projects", {
  id: id(),
  role: text(),
  startedOn: text(),
  endedOn: text(),
  liveUrl: text(),
  sourceUrl: text(),
  featuredPosition: integer(),
  coverKey: text(),
  createdAt: timestamp().notNull(),
  updatedAt: timestamp().notNull(),
});

export const projectImages = sqliteTable(
  "project_images",
  {
    id: id(),
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text().notNull(),
    alt: text().notNull().default(""),
    position: integer().notNull(),
  },
  (t) => [index("project_images_project").on(t.projectId, t.position)],
);

export const projectTranslations = sqliteTable(
  "project_translations",
  {
    id: id(),
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    slug: text().notNull(),
    summary: text().notNull().default(""),
    bodyMd: text().notNull().default(""),
    bodyHtml: text().notNull().default(""),
    state: state(),
    scheduledAt: timestamp(),
    publishedAt: timestamp(),
    updatedAt: timestamp().notNull(),
  },
  (t) => [
    uniqueIndex("project_translations_project_locale").on(t.projectId, t.locale),
    uniqueIndex("project_translations_locale_slug").on(t.locale, t.slug),
    index("project_translations_public").on(t.locale, t.state, t.publishedAt),
  ],
);

// Posts

export const posts = sqliteTable("posts", {
  id: id(),
  coverKey: text(),
  createdAt: timestamp().notNull(),
  updatedAt: timestamp().notNull(),
});

export const postTranslations = sqliteTable(
  "post_translations",
  {
    id: id(),
    postId: integer()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    slug: text().notNull(),
    excerpt: text().notNull().default(""),
    bodyMd: text().notNull().default(""),
    bodyHtml: text().notNull().default(""),
    state: state(),
    scheduledAt: timestamp(),
    publishedAt: timestamp(),
    updatedAt: timestamp().notNull(),
  },
  (t) => [
    uniqueIndex("post_translations_post_locale").on(t.postId, t.locale),
    uniqueIndex("post_translations_locale_slug").on(t.locale, t.slug),
    index("post_translations_public").on(t.locale, t.state, t.publishedAt),
  ],
);

// Tags

export const tags = sqliteTable("tags", {
  id: id(),
  createdAt: timestamp().notNull(),
});

export const tagTranslations = sqliteTable(
  "tag_translations",
  {
    id: id(),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    locale: locale(),
    name: text().notNull(),
    slug: text().notNull(),
  },
  (t) => [
    uniqueIndex("tag_translations_tag_locale").on(t.tagId, t.locale),
    uniqueIndex("tag_translations_locale_slug").on(t.locale, t.slug),
  ],
);

export const projectTags = sqliteTable(
  "project_tags",
  {
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.tagId] }), index("project_tags_tag").on(t.tagId)],
);

export const postTags = sqliteTable(
  "post_tags",
  {
    postId: integer()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index("post_tags_tag").on(t.tagId)],
);

// Profile (singleton, id = 1)

export const profile = sqliteTable("profile", {
  id: integer().primaryKey(),
  email: text(),
  links: text().notNull().default("[]"),
  portraitKey: text(),
  updatedAt: timestamp().notNull(),
});

export const profileTranslations = sqliteTable(
  "profile_translations",
  {
    id: id(),
    profileId: integer()
      .notNull()
      .references(() => profile.id, { onDelete: "cascade" }),
    locale: locale(),
    displayName: text().notNull(),
    headline: text().notNull(),
    intro: text().notNull().default(""),
    bioMd: text().notNull().default(""),
    bioHtml: text().notNull().default(""),
    availability: text().notNull().default(""),
  },
  (t) => [uniqueIndex("profile_translations_profile_locale").on(t.profileId, t.locale)],
);

// Experience

export const experiences = sqliteTable("experiences", {
  id: id(),
  organization: text().notNull(),
  organizationUrl: text(),
  location: text().notNull().default(""),
  startedOn: text().notNull(),
  endedOn: text(),
  position: integer().notNull(),
});

export const experienceTranslations = sqliteTable(
  "experience_translations",
  {
    id: id(),
    experienceId: integer()
      .notNull()
      .references(() => experiences.id, { onDelete: "cascade" }),
    locale: locale(),
    role: text().notNull(),
    summaryMd: text().notNull().default(""),
    summaryHtml: text().notNull().default(""),
  },
  (t) => [uniqueIndex("experience_translations_experience_locale").on(t.experienceId, t.locale)],
);

// Skills

export const skillGroups = sqliteTable("skill_groups", {
  id: id(),
  position: integer().notNull(),
});

export const skillGroupTranslations = sqliteTable(
  "skill_group_translations",
  {
    id: id(),
    skillGroupId: integer()
      .notNull()
      .references(() => skillGroups.id, { onDelete: "cascade" }),
    locale: locale(),
    name: text().notNull(),
  },
  (t) => [uniqueIndex("skill_group_translations_group_locale").on(t.skillGroupId, t.locale)],
);

export const skills = sqliteTable(
  "skills",
  {
    id: id(),
    skillGroupId: integer()
      .notNull()
      .references(() => skillGroups.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull(),
  },
  (t) => [index("skills_group").on(t.skillGroupId, t.position)],
);

// Resume (singleton, id = 1)

export const resume = sqliteTable("resume", {
  id: integer().primaryKey(),
  updatedAt: timestamp().notNull(),
});

export const resumeTranslations = sqliteTable(
  "resume_translations",
  {
    id: id(),
    resumeId: integer()
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    description: text().notNull().default(""),
    pdfKey: text(),
  },
  (t) => [uniqueIndex("resume_translations_resume_locale").on(t.resumeId, t.locale)],
);

// Site settings (singleton, id = 1)

export const siteSettings = sqliteTable("site_settings", {
  id: integer().primaryKey(),
  /** On: visitors see only the opening page and the contact form. */
  openingSoon: integer({ mode: "boolean" }).notNull().default(false),
  /** JSON array of the languages visitors can see. Null: all of them. */
  publicLocales: text(),
  updatedAt: timestamp().notNull(),
});

// Contact

export const contactMessages = sqliteTable(
  "contact_messages",
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    locale: locale(),
    ipHash: text().notNull(),
    readState: text({ enum: READ_STATES }).notNull().default("unread"),
    deliveryState: text({ enum: DELIVERY_STATES }).notNull().default("pending"),
    deliveredAt: timestamp(),
    /** When the last delivery attempt started; a claim that stops two attempts overlapping. */
    attemptedAt: timestamp(),
    lastError: text(),
    createdAt: timestamp().notNull(),
  },
  (t) => [
    index("contact_messages_ip").on(t.ipHash, t.createdAt),
    index("contact_messages_read").on(t.readState, t.createdAt),
  ],
);

// Auth

export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: id(),
    tokenHash: text().notNull(),
    createdAt: timestamp().notNull(),
    expiresAt: timestamp().notNull(),
    lastSeenAt: timestamp().notNull(),
  },
  (t) => [uniqueIndex("admin_sessions_token_hash").on(t.tokenHash)],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: id(),
    ipHash: text().notNull(),
    createdAt: timestamp().notNull(),
  },
  (t) => [index("login_attempts_ip").on(t.ipHash, t.createdAt)],
);

/** Singleton row (id 1): the last accepted TOTP step, so each code works once. */
export const adminTotpState = sqliteTable("admin_totp_state", {
  id: integer().primaryKey(),
  lastStep: integer().notNull(),
});
