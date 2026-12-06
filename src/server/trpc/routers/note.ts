import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { isValidISODate } from "@/lib/calendar";
import { dayNote, user } from "@/server/db/schema";
import { createTRPCRouter, groupMemberProcedure } from "../init";

const isoDate = z.string().refine(isValidISODate, "Invalid date");

export const noteRouter = createTRPCRouter({
  list: groupMemberProcedure
    .input(z.object({ from: isoDate, to: isoDate }))
    .query(({ ctx, input }) =>
      ctx.db
        .select({ date: dayNote.date, text: dayNote.text, authorName: user.name, updatedAt: dayNote.updatedAt })
        .from(dayNote)
        .leftJoin(user, eq(user.id, dayNote.authorId))
        .where(and(eq(dayNote.groupId, input.groupId), gte(dayNote.date, input.from), lte(dayNote.date, input.to)))
        .orderBy(asc(dayNote.date)),
    ),

  /** Empty text deletes the note. */
  set: groupMemberProcedure
    .input(z.object({ date: isoDate, text: z.string().trim().max(500) }))
    .mutation(async ({ ctx, input }) => {
      if (!input.text) {
        await ctx.db.delete(dayNote).where(and(eq(dayNote.groupId, input.groupId), eq(dayNote.date, input.date)));
        return { ok: true };
      }
      await ctx.db
        .insert(dayNote)
        .values({ groupId: input.groupId, date: input.date, text: input.text, authorId: ctx.user.id })
        .onConflictDoUpdate({
          target: [dayNote.groupId, dayNote.date],
          set: { text: input.text, authorId: ctx.user.id, updatedAt: new Date() },
        });
      return { ok: true };
    }),
});
