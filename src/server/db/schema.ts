import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { HeatmapConfig } from "@/lib/heatmap";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`)
    .$onUpdate(() => new Date());

/* ------------------------------------------------------------------ */
/* Auth (Better Auth core tables)                                      */
/* ------------------------------------------------------------------ */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  locale: text("locale"),
  timezone: text("timezone"),
  /** Set once the user finished (or dismissed) the calendar walkthrough. */
  tourCompletedAt: integer("tour_completed_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ------------------------------------------------------------------ */
/* Groups                                                              */
/* ------------------------------------------------------------------ */

export const ROLES = ["OWNER", "ADMIN", "MEMBER"] as const;
export type Role = (typeof ROLES)[number];

import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/constants";
export { WEBHOOK_EVENTS, type WebhookEvent };

export const group = sqliteTable("group", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
  /** Visible daily range in minutes from local midnight (multiples of 30). */
  visibleStartMin: integer("visible_start_min").notNull().default(480),
  visibleEndMin: integer("visible_end_min").notNull().default(1440),
  heatmapConfig: text("heatmap_config", { mode: "json" }).$type<HeatmapConfig>(),
  webhookUrl: text("webhook_url"),
  webhookEvents: text("webhook_events", { mode: "json" })
    .$type<WebhookEvent[]>()
    .notNull()
    .default(sql`'["proposed","confirmed","cancelled","rescheduled"]'`),
  webhookLastError: text("webhook_last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const groupMember = sqliteTable(
  "group_member",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => group.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull().default("MEMBER"),
    /** Inactive members stay in the group but are excluded from the heatmap reference set. */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    joinedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("member_user_idx").on(t.userId)],
);

export const groupInvite = sqliteTable(
  "group_invite",
  {
    id: id(),
    groupId: text("group_id")
      .notNull()
      .references(() => group.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("invite_token_idx").on(t.token)],
);

/* ------------------------------------------------------------------ */
/* Availability (per user, shared across groups)                       */
/* ------------------------------------------------------------------ */

export const AVAILABILITY_STATES = ["YES", "MAYBE", "NO", "UNSET"] as const;
export type AvailabilityState = (typeof AVAILABILITY_STATES)[number];
export const RULE_STATES = ["YES", "MAYBE", "NO"] as const;
export type RuleState = (typeof RULE_STATES)[number];

export const availabilityRule = sqliteTable(
  "availability_rule",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** IANA zone the wall-clock times below are interpreted in. */
    timezone: text("timezone").notNull(),
    /** Bitmask, Monday = bit 0 … Sunday = bit 6. */
    weekdays: integer("weekdays").notNull(),
    /** Minutes from local midnight, multiple of 30, 0..1410. */
    startMin: integer("start_min").notNull(),
    /** Minutes from local midnight, multiple of 30, 30..1440 (1440 = end of day). */
    endMin: integer("end_min").notNull(),
    state: text("state", { enum: RULE_STATES }).notNull(),
    /** Inclusive local dates (YYYY-MM-DD), optional. */
    validFrom: text("valid_from"),
    validUntil: text("valid_until"),
    /** Repeat every N weeks (1 = weekly). */
    intervalWeeks: integer("interval_weeks").notNull().default(1),
    /** Monday of the first week the rule applies; required when intervalWeeks > 1. */
    anchorDate: text("anchor_date"),
    paused: integer("paused", { mode: "boolean" }).notNull().default(false),
    /** Higher position wins when rules overlap. */
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("rule_user_idx").on(t.userId)],
);

/** One row per user per 30-minute slot (slot start in UTC epoch ms). Always wins over rules. */
export const availabilityOverride = sqliteTable(
  "availability_override",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    slotStart: integer("slot_start").notNull(),
    state: text("state", { enum: AVAILABILITY_STATES }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.slotStart] })],
);

/* ------------------------------------------------------------------ */
/* Notes, sessions, games                                              */
/* ------------------------------------------------------------------ */

export const dayNote = sqliteTable(
  "day_note",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => group.id, { onDelete: "cascade" }),
    /** Local date in the group's timezone (YYYY-MM-DD). */
    date: text("date").notNull(),
    text: text("text").notNull(),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.date] })],
);

export const SESSION_STATUSES = ["PROPOSED", "CONFIRMED", "CANCELLED"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export type SnackEntry = { id: string; userId: string | null; item: string };

export const gameSession = sqliteTable(
  "game_session",
  {
    id: id(),
    groupId: text("group_id")
      .notNull()
      .references(() => group.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: SESSION_STATUSES }).notNull().default("PROPOSED"),
    hostUserId: text("host_user_id").references(() => user.id, { onDelete: "set null" }),
    location: text("location"),
    snacks: text("snacks", { mode: "json" }).$type<SnackEntry[]>().notNull().default(sql`'[]'`),
    notes: text("notes"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_group_time_idx").on(t.groupId, t.startsAt)],
);

export const gameSuggestion = sqliteTable(
  "game_suggestion",
  {
    id: id(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gameSession.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    minPlayers: integer("min_players"),
    maxPlayers: integer("max_players"),
    playtimeMin: integer("playtime_min"),
    url: text("url"),
    suggestedBy: text("suggested_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("suggestion_session_idx").on(t.sessionId)],
);

export const gameVote = sqliteTable(
  "game_vote",
  {
    suggestionId: text("suggestion_id")
      .notNull()
      .references(() => gameSuggestion.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.suggestionId, t.userId] })],
);

/* ------------------------------------------------------------------ */
/* Relations                                                           */
/* ------------------------------------------------------------------ */

export const userRelations = relations(user, ({ many }) => ({
  memberships: many(groupMember),
}));

export const groupRelations = relations(group, ({ many }) => ({
  members: many(groupMember),
  invites: many(groupInvite),
  sessions: many(gameSession),
}));

export const groupMemberRelations = relations(groupMember, ({ one }) => ({
  group: one(group, { fields: [groupMember.groupId], references: [group.id] }),
  user: one(user, { fields: [groupMember.userId], references: [user.id] }),
}));

export const groupInviteRelations = relations(groupInvite, ({ one }) => ({
  group: one(group, { fields: [groupInvite.groupId], references: [group.id] }),
}));

export const gameSessionRelations = relations(gameSession, ({ one, many }) => ({
  group: one(group, { fields: [gameSession.groupId], references: [group.id] }),
  host: one(user, { fields: [gameSession.hostUserId], references: [user.id] }),
  suggestions: many(gameSuggestion),
}));

export const gameSuggestionRelations = relations(gameSuggestion, ({ one, many }) => ({
  session: one(gameSession, { fields: [gameSuggestion.sessionId], references: [gameSession.id] }),
  votes: many(gameVote),
}));

export const gameVoteRelations = relations(gameVote, ({ one }) => ({
  suggestion: one(gameSuggestion, {
    fields: [gameVote.suggestionId],
    references: [gameSuggestion.id],
  }),
  user: one(user, { fields: [gameVote.userId], references: [user.id] }),
}));
