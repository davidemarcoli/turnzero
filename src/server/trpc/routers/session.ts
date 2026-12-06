import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gt, gte, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import {
  gameSession,
  gameSuggestion,
  gameVote,
  groupMember,
  SESSION_STATUSES,
  user,
  type SessionStatus,
} from "@/server/db/schema";
import type { AvailabilityState } from "@/lib/availability";
import { instantsBetween, loadAvailability } from "@/server/availability";
import { notifySession } from "@/server/webhooks";
import { createTRPCRouter, groupMemberProcedure, hasRole } from "../init";

const MAX_DURATION = 24 * 60 * 60_000;
const timeRange = z
  .object({ startsAt: z.date(), endsAt: z.date() })
  .refine((v) => v.endsAt > v.startsAt, { message: "End must be after start", path: ["endsAt"] })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() <= MAX_DURATION, {
    message: "Too long",
    path: ["endsAt"],
  });

const snack = z.object({ id: z.string().max(64), userId: z.string().nullable(), item: z.string().trim().min(1).max(120) });

async function loadSession(ctx: { db: typeof import("@/server/db").db }, groupId: string, sessionId: string) {
  const s = await ctx.db.query.gameSession.findFirst({
    where: and(eq(gameSession.id, sessionId), eq(gameSession.groupId, groupId)),
  });
  if (!s) throw new TRPCError({ code: "NOT_FOUND" });
  return s;
}

async function assertMember(ctx: { db: typeof import("@/server/db").db }, groupId: string, userId: string | null | undefined) {
  if (!userId) return;
  const m = await ctx.db.query.groupMember.findFirst({
    where: and(eq(groupMember.groupId, groupId), eq(groupMember.userId, userId)),
  });
  if (!m) throw new TRPCError({ code: "BAD_REQUEST", message: "Host must be a group member" });
}

export const sessionRouter = createTRPCRouter({
  /** Sessions overlapping [from, to) – for calendar overlays. */
  list: groupMemberProcedure
    .input(z.object({ from: z.date(), to: z.date() }))
    .query(({ ctx, input }) =>
      ctx.db
        .select({
          id: gameSession.id,
          title: gameSession.title,
          startsAt: gameSession.startsAt,
          endsAt: gameSession.endsAt,
          status: gameSession.status,
          location: gameSession.location,
        })
        .from(gameSession)
        .where(
          and(
            eq(gameSession.groupId, input.groupId),
            lt(gameSession.startsAt, input.to),
            gt(gameSession.endsAt, input.from),
          ),
        )
        .orderBy(asc(gameSession.startsAt)),
    ),

  /** Aggregated availability of every member for the whole session window. */
  attendance: groupMemberProcedure.input(z.object({ sessionId: z.string() })).query(async ({ ctx, input }) => {
    const s = await loadSession(ctx, input.groupId, input.sessionId);
    const members = await ctx.db
      .select({ userId: user.id, name: user.name, image: user.image })
      .from(groupMember)
      .innerJoin(user, eq(user.id, groupMember.userId))
      .where(and(eq(groupMember.groupId, input.groupId), eq(groupMember.active, true)))
      .orderBy(asc(user.name));
    const availability = await loadAvailability(
      ctx.db,
      members.map((m) => m.userId),
      instantsBetween(s.startsAt.getTime(), s.endsAt.getTime()),
    );
    return members.map((m) => {
      const states = availability.get(m.userId)?.states ?? [];
      const state: AvailabilityState = states.some((x) => x === "NO")
        ? "NO"
        : states.length > 0 && states.every((x) => x === "YES")
          ? "YES"
          : states.length > 0 && states.every((x) => x === "YES" || x === "MAYBE")
            ? "MAYBE"
            : "UNSET";
      return { ...m, state };
    });
  }),

  overview: groupMemberProcedure.query(async ({ ctx, input }) => {
    const now = new Date();
    const cols = {
      id: gameSession.id,
      title: gameSession.title,
      startsAt: gameSession.startsAt,
      endsAt: gameSession.endsAt,
      status: gameSession.status,
      location: gameSession.location,
    };
    const [upcoming, past] = await Promise.all([
      ctx.db
        .select(cols)
        .from(gameSession)
        .where(and(eq(gameSession.groupId, input.groupId), gte(gameSession.endsAt, now)))
        .orderBy(asc(gameSession.startsAt)),
      ctx.db
        .select(cols)
        .from(gameSession)
        .where(and(eq(gameSession.groupId, input.groupId), lt(gameSession.endsAt, now)))
        .orderBy(desc(gameSession.startsAt))
        .limit(30),
    ]);
    return { upcoming, past };
  }),

  get: groupMemberProcedure.input(z.object({ sessionId: z.string() })).query(async ({ ctx, input }) => {
    const s = await ctx.db.query.gameSession.findFirst({
      where: and(eq(gameSession.id, input.sessionId), eq(gameSession.groupId, input.groupId)),
      with: { host: { columns: { id: true, name: true, image: true } } },
    });
    if (!s) throw new TRPCError({ code: "NOT_FOUND" });

    const suggestions = await ctx.db
      .select({
        id: gameSuggestion.id,
        name: gameSuggestion.name,
        minPlayers: gameSuggestion.minPlayers,
        maxPlayers: gameSuggestion.maxPlayers,
        playtimeMin: gameSuggestion.playtimeMin,
        url: gameSuggestion.url,
        suggestedBy: gameSuggestion.suggestedBy,
        suggestedByName: user.name,
        createdAt: gameSuggestion.createdAt,
      })
      .from(gameSuggestion)
      .leftJoin(user, eq(user.id, gameSuggestion.suggestedBy))
      .where(eq(gameSuggestion.sessionId, s.id));
    const votes = suggestions.length
      ? await ctx.db
          .select({ suggestionId: gameVote.suggestionId, userId: user.id, name: user.name, image: user.image })
          .from(gameVote)
          .innerJoin(user, eq(user.id, gameVote.userId))
          .where(inArray(gameVote.suggestionId, suggestions.map((g) => g.id)))
          .orderBy(asc(gameVote.createdAt))
      : [];

    const isAdmin = hasRole(ctx.membership.role, "ADMIN");
    return {
      ...s,
      viewerId: ctx.user.id,
      canEdit: isAdmin || s.createdBy === ctx.user.id,
      canConfirm: isAdmin,
      suggestions: suggestions
        .map((g) => {
          const voters = votes.filter((v) => v.suggestionId === g.id).map(({ userId, name, image }) => ({ userId, name, image }));
          return {
            ...g,
            voters,
            votes: voters.length,
            myVote: voters.some((v) => v.userId === ctx.user.id),
            canDelete: isAdmin || g.suggestedBy === ctx.user.id,
          };
        })
        .sort((a, b) => b.votes - a.votes || +a.createdAt - +b.createdAt),
    };
  }),

  create: groupMemberProcedure
    .input(
      z
        .object({
          title: z.string().trim().min(1).max(120),
          status: z.enum(["PROPOSED", "CONFIRMED"]).default("PROPOSED"),
          hostUserId: z.string().nullable().optional(),
          location: z.string().trim().max(200).nullable().optional(),
        })
        .and(timeRange),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.status === "CONFIRMED" && !hasRole(ctx.membership.role, "ADMIN")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can confirm sessions" });
      }
      await assertMember(ctx, input.groupId, input.hostUserId);
      const [s] = await ctx.db
        .insert(gameSession)
        .values({
          groupId: input.groupId,
          title: input.title,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          status: input.status,
          hostUserId: input.hostUserId ?? null,
          location: input.location || null,
          createdBy: ctx.user.id,
        })
        .returning({ id: gameSession.id });
      notifySession(s.id, input.status === "CONFIRMED" ? "confirmed" : "proposed", ctx.user.id);
      return s;
    }),

  /** Core fields (title/time/host) need creator or admin; notes fields are open to all members. */
  update: groupMemberProcedure
    .input(
      z.object({
        sessionId: z.string(),
        title: z.string().trim().min(1).max(120).optional(),
        startsAt: z.date().optional(),
        endsAt: z.date().optional(),
        hostUserId: z.string().nullable().optional(),
        location: z.string().trim().max(200).nullable().optional(),
        notes: z.string().max(10_000).nullable().optional(),
        snacks: z.array(snack).max(50).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const s = await loadSession(ctx, input.groupId, input.sessionId);
      const canEdit = hasRole(ctx.membership.role, "ADMIN") || s.createdBy === ctx.user.id;
      const coreChange =
        input.title !== undefined ||
        input.startsAt !== undefined ||
        input.endsAt !== undefined ||
        input.hostUserId !== undefined;
      if (coreChange && !canEdit) throw new TRPCError({ code: "FORBIDDEN" });

      const startsAt = input.startsAt ?? s.startsAt;
      const endsAt = input.endsAt ?? s.endsAt;
      const range = timeRange.safeParse({ startsAt, endsAt });
      if (!range.success) throw new TRPCError({ code: "BAD_REQUEST", message: range.error.issues[0].message });
      if (input.hostUserId) await assertMember(ctx, input.groupId, input.hostUserId);

      const { groupId: _g, sessionId: _s, ...patch } = input;
      void _g;
      void _s;
      await ctx.db
        .update(gameSession)
        .set({ ...patch, location: patch.location === "" ? null : patch.location })
        .where(eq(gameSession.id, s.id));

      const rescheduled = startsAt.getTime() !== s.startsAt.getTime() || endsAt.getTime() !== s.endsAt.getTime();
      if (rescheduled && s.status !== "CANCELLED") notifySession(s.id, "rescheduled", ctx.user.id);
      return { ok: true };
    }),

  setStatus: groupMemberProcedure
    .input(z.object({ sessionId: z.string(), status: z.enum(SESSION_STATUSES) }))
    .mutation(async ({ ctx, input }) => {
      const s = await loadSession(ctx, input.groupId, input.sessionId);
      const isAdmin = hasRole(ctx.membership.role, "ADMIN");
      const ownCancel = input.status === "CANCELLED" && s.createdBy === ctx.user.id;
      if (!isAdmin && !ownCancel) throw new TRPCError({ code: "FORBIDDEN" });
      if (s.status === input.status) return { ok: true };
      await ctx.db.update(gameSession).set({ status: input.status }).where(eq(gameSession.id, s.id));
      const event: Partial<Record<SessionStatus, "confirmed" | "cancelled" | "proposed">> = {
        CONFIRMED: "confirmed",
        CANCELLED: "cancelled",
      };
      const kind = event[input.status];
      if (kind) notifySession(s.id, kind, ctx.user.id);
      return { ok: true };
    }),

  delete: groupMemberProcedure.input(z.object({ sessionId: z.string() })).mutation(async ({ ctx, input }) => {
    const s = await loadSession(ctx, input.groupId, input.sessionId);
    if (!hasRole(ctx.membership.role, "ADMIN") && s.createdBy !== ctx.user.id) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    await ctx.db.delete(gameSession).where(eq(gameSession.id, s.id));
    return { ok: true };
  }),

  /* ------------------------------ games ------------------------------ */

  suggestGame: groupMemberProcedure
    .input(
      z.object({
        sessionId: z.string(),
        name: z.string().trim().min(1).max(120),
        minPlayers: z.number().int().min(1).max(99).nullable().optional(),
        maxPlayers: z.number().int().min(1).max(99).nullable().optional(),
        playtimeMin: z.number().int().min(1).max(24 * 60).nullable().optional(),
        url: z.url({ protocol: /^https?$/ }).max(500).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const s = await loadSession(ctx, input.groupId, input.sessionId);
      const [g] = await ctx.db
        .insert(gameSuggestion)
        .values({
          sessionId: s.id,
          name: input.name,
          minPlayers: input.minPlayers ?? null,
          maxPlayers: input.maxPlayers ?? null,
          playtimeMin: input.playtimeMin ?? null,
          url: input.url ?? null,
          suggestedBy: ctx.user.id,
        })
        .returning({ id: gameSuggestion.id });
      // Suggesting implies wanting to play it.
      await ctx.db.insert(gameVote).values({ suggestionId: g.id, userId: ctx.user.id }).onConflictDoNothing();
      return g;
    }),

  toggleVote: groupMemberProcedure
    .input(z.object({ suggestionId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const g = await ctx.db
        .select({ id: gameSuggestion.id })
        .from(gameSuggestion)
        .innerJoin(gameSession, eq(gameSession.id, gameSuggestion.sessionId))
        .where(and(eq(gameSuggestion.id, input.suggestionId), eq(gameSession.groupId, input.groupId)))
        .get();
      if (!g) throw new TRPCError({ code: "NOT_FOUND" });
      const removed = await ctx.db
        .delete(gameVote)
        .where(and(eq(gameVote.suggestionId, g.id), eq(gameVote.userId, ctx.user.id)))
        .returning();
      if (removed.length === 0) await ctx.db.insert(gameVote).values({ suggestionId: g.id, userId: ctx.user.id });
      return { voted: removed.length === 0 };
    }),

  deleteSuggestion: groupMemberProcedure
    .input(z.object({ suggestionId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const g = await ctx.db
        .select({ id: gameSuggestion.id, suggestedBy: gameSuggestion.suggestedBy })
        .from(gameSuggestion)
        .innerJoin(gameSession, eq(gameSession.id, gameSuggestion.sessionId))
        .where(and(eq(gameSuggestion.id, input.suggestionId), eq(gameSession.groupId, input.groupId)))
        .get();
      if (!g) throw new TRPCError({ code: "NOT_FOUND" });
      if (!hasRole(ctx.membership.role, "ADMIN") && g.suggestedBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await ctx.db.delete(gameSuggestion).where(eq(gameSuggestion.id, g.id));
      return { ok: true };
    }),
});
