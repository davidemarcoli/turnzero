import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { encodeSources, encodeStates, type AvailabilityState } from "@/lib/availability";
import { buildDays, isValidISODate, SLOT_MS, startOfWeek } from "@/lib/calendar";
import { loadAvailability } from "@/server/availability";
import { isValidTimeZone } from "@/lib/time";
import {
  AVAILABILITY_STATES,
  availabilityOverride,
  availabilityRule,
  group,
  groupMember,
  RULE_STATES,
  user,
} from "@/server/db/schema";
import { createTRPCRouter, groupMemberProcedure, protectedProcedure } from "../init";

const isoDate = z.string().refine(isValidISODate, "Invalid date");
const halfHour = (min: number, max: number) =>
  z.number().int().min(min).max(max).refine((v) => v % 30 === 0, "Must be a multiple of 30");

const ruleInput = z
  .object({
    timezone: z.string().refine(isValidTimeZone),
    weekdays: z.number().int().min(1).max(127),
    startMin: halfHour(0, 1410),
    endMin: halfHour(30, 1440),
    state: z.enum(RULE_STATES),
    validFrom: isoDate.nullable(),
    validUntil: isoDate.nullable(),
    paused: z.boolean(),
    intervalWeeks: z.number().int().min(1).max(8).default(1),
    anchorDate: isoDate.nullable().default(null),
  })
  .refine((r) => r.intervalWeeks === 1 || r.anchorDate != null, {
    message: "A first week is required",
    path: ["anchorDate"],
  })
  .transform((r) => ({
    ...r,
    // Normalize to the Monday of that week; irrelevant (null) for weekly rules.
    anchorDate: r.intervalWeeks > 1 && r.anchorDate ? startOfWeek(r.anchorDate) : null,
  }))
  .refine((r) => r.startMin < r.endMin, { message: "End must be after start", path: ["endMin"] })
  .refine((r) => !r.validFrom || !r.validUntil || r.validFrom <= r.validUntil, {
    message: "Invalid date range",
    path: ["validUntil"],
  });

export const availabilityRouter = createTRPCRouter({
  /**
   * Group availability for a range of local dates in the group's time zone.
   * States are encoded one char per instant (Y/M/N/-); `sources` (o/r/-) only for the caller.
   */
  range: groupMemberProcedure
    .input(z.object({ from: isoDate, days: z.number().int().min(1).max(42) }))
    .query(async ({ ctx, input }) => {
      const g = await ctx.db.query.group.findFirst({
        where: eq(group.id, input.groupId),
        columns: { timezone: true },
      });
      if (!g) throw new TRPCError({ code: "NOT_FOUND" });
      const { days, instants } = buildDays(input.from, input.days, g.timezone);
      const index = new Map(instants.map((t, i) => [t, i]));

      const members = await ctx.db
        .select({
          userId: user.id,
          name: user.name,
          image: user.image,
          active: groupMember.active,
        })
        .from(groupMember)
        .innerJoin(user, eq(user.id, groupMember.userId))
        .where(eq(groupMember.groupId, input.groupId))
        .orderBy(asc(user.name));
      const availability = await loadAvailability(
        ctx.db,
        members.map((m) => m.userId),
        instants,
      );
      const result = members.map((m) => {
        const resolved = availability.get(m.userId)!;
        return {
          ...m,
          states: encodeStates(resolved.states),
          sources: m.userId === ctx.user.id ? encodeSources(resolved.sources) : null,
        };
      });

      return {
        timezone: g.timezone,
        days: days.map((d) => ({
          date: d.date,
          dayOfWeek: d.dayOfWeek,
          slots: d.slots.map((s) => ({ m: s.localMin, i: s.instants.map((t) => index.get(t)!) })),
        })),
        instants,
        members: result,
      };
    }),

  /** Write date overrides for the caller. `RESET` deletes the override (falls back to rules). */
  setOverrides: protectedProcedure
    .input(
      z.object({
        entries: z
          .array(
            z.object({
              slotStart: z.number().int().refine((v) => v % SLOT_MS === 0, "Unaligned slot"),
              state: z.enum([...AVAILABILITY_STATES, "RESET"]),
            }),
          )
          .min(1)
          .max(5000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Last write per slot wins within a batch.
      const latest = new Map(input.entries.map((e) => [e.slotStart, e.state]));
      const reset = [...latest].filter(([, s]) => s === "RESET").map(([t]) => t);
      const upserts = [...latest]
        .filter(([, s]) => s !== "RESET")
        .map(([slotStart, state]) => ({
          userId: ctx.user.id,
          slotStart,
          state: state as AvailabilityState,
          updatedAt: new Date(),
        }));

      await ctx.db.transaction(async (tx) => {
        for (let i = 0; i < reset.length; i += 500) {
          await tx
            .delete(availabilityOverride)
            .where(
              and(
                eq(availabilityOverride.userId, ctx.user.id),
                inArray(availabilityOverride.slotStart, reset.slice(i, i + 500)),
              ),
            );
        }
        for (let i = 0; i < upserts.length; i += 500) {
          await tx
            .insert(availabilityOverride)
            .values(upserts.slice(i, i + 500))
            .onConflictDoUpdate({
              target: [availabilityOverride.userId, availabilityOverride.slotStart],
              set: { state: sqlExcluded("state"), updatedAt: new Date() },
            });
        }
      });
      return { count: latest.size };
    }),

  /* ------------------------------ rules ------------------------------ */

  listRules: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select()
      .from(availabilityRule)
      .where(eq(availabilityRule.userId, ctx.user.id))
      .orderBy(asc(availabilityRule.position), asc(availabilityRule.createdAt)),
  ),

  createRule: protectedProcedure.input(ruleInput).mutation(async ({ ctx, input }) => {
    const existing = await ctx.db
      .select({ position: availabilityRule.position })
      .from(availabilityRule)
      .where(eq(availabilityRule.userId, ctx.user.id));
    const position = existing.reduce((max, r) => Math.max(max, r.position + 1), 0);
    const [rule] = await ctx.db
      .insert(availabilityRule)
      .values({ ...input, userId: ctx.user.id, position })
      .returning();
    return rule;
  }),

  updateRule: protectedProcedure
    .input(z.object({ id: z.string(), data: ruleInput }))
    .mutation(async ({ ctx, input }) => {
      const res = await ctx.db
        .update(availabilityRule)
        .set(input.data)
        .where(and(eq(availabilityRule.id, input.id), eq(availabilityRule.userId, ctx.user.id)))
        .returning({ id: availabilityRule.id });
      if (res.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      return { ok: true };
    }),

  setRulePaused: protectedProcedure
    .input(z.object({ id: z.string(), paused: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(availabilityRule)
        .set({ paused: input.paused })
        .where(and(eq(availabilityRule.id, input.id), eq(availabilityRule.userId, ctx.user.id)));
      return { ok: true };
    }),

  deleteRule: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .delete(availabilityRule)
      .where(and(eq(availabilityRule.id, input.id), eq(availabilityRule.userId, ctx.user.id)));
    return { ok: true };
  }),
});

function sqlExcluded(column: string) {
  return sql.raw(`excluded.${column}`);
}
