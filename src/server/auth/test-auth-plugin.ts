import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

/**
 * TEST-ONLY: signs in (and creates, if needed) a user without Discord.
 * Only registered when `testAuthEnabled` is true – never in production builds.
 */
export const testAuthPlugin = () =>
  ({
    id: "turnzero-test-auth",
    endpoints: {
      testLogin: createAuthEndpoint(
        "/test/login",
        {
          method: "POST",
          body: z.object({
            name: z.string().min(1),
            email: z.email().optional(),
            locale: z.enum(["de", "en"]).optional(),
            // New test users skip the calendar walkthrough unless a test opts in.
            tour: z.boolean().optional(),
          }),
        },
        async (ctx) => {
          const { name, locale, tour } = ctx.body;
          const email = ctx.body.email ?? `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@test.local`;
          const adapter = ctx.context.internalAdapter;
          const existing = await adapter.findUserByEmail(email);
          const user =
            existing?.user ??
            (await adapter.createUser(
              { name, email, emailVerified: true, image: null, locale: locale ?? null, tourCompletedAt: tour ? null : new Date() },
              { method: "test" },
            ));
          const session = await adapter.createSession(user.id, false);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ userId: user.id });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
