import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { env } from "@/env";
import { DEFAULT_HEATMAP_CONFIG, normalizeHeatmapConfig } from "@/lib/heatmap";
import { isValidTimeZone } from "@/lib/time";
import { isDiscordWebhookUrl } from "@/lib/discord";
import { group, groupInvite, groupMember, user, WEBHOOK_EVENTS } from "@/server/db/schema";
import { sendTestWebhook } from "@/server/webhooks";
import {
  createTRPCRouter,
  groupAdminProcedure,
  groupMemberProcedure,
  hasRole,
  protectedProcedure,
} from "../init";

const timezone = z.string().refine(isValidTimeZone, "Invalid time zone");
const halfHour = (min: number, max: number) =>
  z.number().int().min(min).max(max).refine((v) => v % 30 === 0, "Must be a multiple of 30");

function newInviteToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Buffer.from(bytes).toString("base64url");
}

function inviteState(inv: typeof groupInvite.$inferSelect, now = Date.now()) {
  if (inv.revokedAt) return "revoked" as const;
  if (inv.expiresAt && inv.expiresAt.getTime() < now) return "expired" as const;
  if (inv.maxUses != null && inv.uses >= inv.maxUses) return "exhausted" as const;
  return "valid" as const;
}

export const groupRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: group.id,
        name: group.name,
        role: groupMember.role,
        memberCount: sql<number>`(select count(*) from group_member gm where gm.group_id = ${group.id})`,
      })
      .from(groupMember)
      .innerJoin(group, eq(group.id, groupMember.groupId))
      .where(eq(groupMember.userId, ctx.user.id))
      .orderBy(asc(group.name));
    return rows;
  }),

  get: groupMemberProcedure.query(async ({ ctx, input }) => {
    const g = await ctx.db.query.group.findFirst({ where: eq(group.id, input.groupId) });
    if (!g) throw new TRPCError({ code: "NOT_FOUND" });
    const members = await ctx.db
      .select({
        userId: user.id,
        name: user.name,
        image: user.image,
        role: groupMember.role,
        active: groupMember.active,
        joinedAt: groupMember.joinedAt,
      })
      .from(groupMember)
      .innerJoin(user, eq(user.id, groupMember.userId))
      .where(eq(groupMember.groupId, input.groupId))
      .orderBy(asc(user.name));
    const isAdmin = hasRole(ctx.membership.role, "ADMIN");
    return {
      id: g.id,
      name: g.name,
      timezone: g.timezone,
      visibleStartMin: g.visibleStartMin,
      visibleEndMin: g.visibleEndMin,
      heatmapConfig: normalizeHeatmapConfig(g.heatmapConfig ?? DEFAULT_HEATMAP_CONFIG),
      // Webhook URL contains a secret token – only admins get to see it.
      webhookUrl: isAdmin ? g.webhookUrl : null,
      webhookConfigured: !!g.webhookUrl,
      webhookEvents: g.webhookEvents,
      webhookLastError: isAdmin ? g.webhookLastError : null,
      myRole: ctx.membership.role,
      members,
    };
  }),

  create: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(80), timezone: timezone.optional() }))
    .mutation(async ({ ctx, input }) => {
      const [g] = await ctx.db
        .insert(group)
        .values({
          name: input.name,
          timezone: input.timezone ?? env.DEFAULT_TIMEZONE,
          heatmapConfig: DEFAULT_HEATMAP_CONFIG,
        })
        .returning({ id: group.id });
      await ctx.db.insert(groupMember).values({ groupId: g.id, userId: ctx.user.id, role: "OWNER" });
      return g;
    }),

  update: groupAdminProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(80).optional(),
        timezone: timezone.optional(),
        visibleStartMin: halfHour(0, 1410).optional(),
        visibleEndMin: halfHour(30, 1440).optional(),
        heatmapConfig: z
          .object({
            minPlayers: z.number().int().min(1).max(100).nullable(),
            maxMissingForGood: z.number().int().min(0).max(100),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { groupId, ...patch } = input;
      if (
        patch.visibleStartMin != null &&
        patch.visibleEndMin != null &&
        patch.visibleStartMin >= patch.visibleEndMin
      ) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Visible range is empty" });
      }
      if (Object.keys(patch).length === 0) return { ok: true };
      await ctx.db.update(group).set(patch).where(eq(group.id, groupId));
      return { ok: true };
    }),

  delete: groupMemberProcedure.mutation(async ({ ctx, input }) => {
    if (ctx.membership.role !== "OWNER") throw new TRPCError({ code: "FORBIDDEN" });
    await ctx.db.delete(group).where(eq(group.id, input.groupId));
    return { ok: true };
  }),

  updateWebhook: groupAdminProcedure
    .input(
      z.object({
        url: z
          .string()
          .trim()
          .refine((v) => v === "" || isDiscordWebhookUrl(v), "Not a Discord webhook URL"),
        events: z.array(z.enum(WEBHOOK_EVENTS)),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(group)
        .set({ webhookUrl: input.url || null, webhookEvents: input.events, webhookLastError: null })
        .where(eq(group.id, input.groupId));
      return { ok: true };
    }),

  testWebhook: groupAdminProcedure
    .input(z.object({ url: z.string().trim().refine(isDiscordWebhookUrl, "Not a Discord webhook URL") }))
    .mutation(({ ctx, input }) => sendTestWebhook(input.groupId, input.url, ctx.user.id)),

  /* ---------------------------- members ---------------------------- */

  setMemberRole: groupAdminProcedure
    .input(z.object({ userId: z.string(), role: z.enum(["ADMIN", "MEMBER"]) }))
    .mutation(async ({ ctx, input }) => {
      const target = await ctx.db.query.groupMember.findFirst({
        where: and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, input.userId)),
      });
      if (!target) throw new TRPCError({ code: "NOT_FOUND" });
      if (target.role === "OWNER") throw new TRPCError({ code: "FORBIDDEN" });
      await ctx.db
        .update(groupMember)
        .set({ role: input.role })
        .where(and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, input.userId)));
      return { ok: true };
    }),

  setMemberActive: groupAdminProcedure
    .input(z.object({ userId: z.string(), active: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(groupMember)
        .set({ active: input.active })
        .where(and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, input.userId)));
      return { ok: true };
    }),

  removeMember: groupAdminProcedure
    .input(z.object({ userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const target = await ctx.db.query.groupMember.findFirst({
        where: and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, input.userId)),
      });
      if (!target) throw new TRPCError({ code: "NOT_FOUND" });
      if (target.role === "OWNER") throw new TRPCError({ code: "FORBIDDEN" });
      if (target.role === "ADMIN" && ctx.membership.role !== "OWNER") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await ctx.db
        .delete(groupMember)
        .where(and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, input.userId)));
      return { ok: true };
    }),

  leave: groupMemberProcedure.mutation(async ({ ctx, input }) => {
    if (ctx.membership.role === "OWNER") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Owner cannot leave the group" });
    }
    await ctx.db
      .delete(groupMember)
      .where(and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, ctx.user.id)));
    return { ok: true };
  }),

  /* ---------------------------- invites ---------------------------- */

  listInvites: groupAdminProcedure.query(async ({ ctx, input }) => {
    const rows = await ctx.db.query.groupInvite.findMany({
      where: eq(groupInvite.groupId, input.groupId),
      orderBy: (i, { desc }) => [desc(i.createdAt)],
    });
    return rows.map((r) => ({ ...r, state: inviteState(r) }));
  }),

  createInvite: groupAdminProcedure
    .input(
      z.object({
        expiresInDays: z.number().int().min(1).max(365).nullable(),
        maxUses: z.number().int().min(1).max(1000).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [inv] = await ctx.db
        .insert(groupInvite)
        .values({
          groupId: input.groupId,
          token: newInviteToken(),
          createdBy: ctx.user.id,
          expiresAt: input.expiresInDays
            ? new Date(Date.now() + input.expiresInDays * 86_400_000)
            : null,
          maxUses: input.maxUses,
        })
        .returning();
      return inv;
    }),

  revokeInvite: groupAdminProcedure
    .input(z.object({ inviteId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(groupInvite)
        .set({ revokedAt: new Date() })
        .where(and(eq(groupInvite.id, input.inviteId), eq(groupInvite.groupId, input.groupId)));
      return { ok: true };
    }),

  previewInvite: protectedProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ ctx, input }) => {
      const inv = await ctx.db.query.groupInvite.findFirst({
        where: eq(groupInvite.token, input.token),
        with: { group: true },
      });
      if (!inv) return { state: "invalid" as const };
      const state = inviteState(inv);
      const member = await ctx.db.query.groupMember.findFirst({
        where: and(eq(groupMember.groupId, inv.groupId), eq(groupMember.userId, ctx.user.id)),
      });
      return {
        state,
        groupId: inv.groupId,
        groupName: inv.group.name,
        alreadyMember: !!member,
      };
    }),

  acceptInvite: protectedProcedure
    .input(z.object({ token: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        const inv = await tx.query.groupInvite.findFirst({ where: eq(groupInvite.token, input.token) });
        if (!inv || inviteState(inv) !== "valid") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invite is no longer valid" });
        }
        const existing = await tx.query.groupMember.findFirst({
          where: and(eq(groupMember.groupId, inv.groupId), eq(groupMember.userId, ctx.user.id)),
        });
        if (!existing) {
          await tx.insert(groupMember).values({ groupId: inv.groupId, userId: ctx.user.id });
          await tx
            .update(groupInvite)
            .set({ uses: sql`${groupInvite.uses} + 1` })
            .where(eq(groupInvite.id, inv.id));
        }
        return { groupId: inv.groupId };
      });
    }),
});
