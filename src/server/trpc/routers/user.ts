import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/config";
import { isValidTimeZone } from "@/lib/time";
import { user } from "@/server/db/schema";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "../init";

export const userRouter = createTRPCRouter({
  me: protectedProcedure.query(({ ctx }) => ctx.user),

  /** Works signed-out too (cookie only); persists to the profile when signed in. */
  setLocale: publicProcedure
    .input(z.object({ locale: z.enum(LOCALES) }))
    .mutation(async ({ ctx, input }) => {
      (await cookies()).set(LOCALE_COOKIE, input.locale, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
      if (ctx.session) {
        await ctx.db.update(user).set({ locale: input.locale }).where(eq(user.id, ctx.session.user.id));
      }
      return { ok: true };
    }),

  completeTour: protectedProcedure.mutation(async ({ ctx }) => {
    await ctx.db.update(user).set({ tourCompletedAt: new Date() }).where(eq(user.id, ctx.user.id));
    return { ok: true };
  }),

  setTimezone: protectedProcedure
    .input(z.object({ timezone: z.string().refine(isValidTimeZone) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(user).set({ timezone: input.timezone }).where(eq(user.id, ctx.user.id));
      return { ok: true };
    }),
});
