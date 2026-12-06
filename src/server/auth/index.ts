import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { cache } from "react";
import { APP_NAME } from "@/config/app";
import { env, testAuthEnabled } from "@/env";
import { db } from "@/server/db";
import { account, session, user, verification } from "@/server/db/schema";
import { testAuthPlugin } from "./test-auth-plugin";

export const auth = betterAuth({
  appName: APP_NAME,
  baseURL: env.APP_URL,
  secret: env.AUTH_SECRET,
  trustedOrigins: [env.APP_URL],
  database: drizzleAdapter(db, {
    provider: "sqlite",
    schema: { user, session, account, verification },
  }),
  // Discord is the only login method exposed for now. Additional providers (OIDC, email) can be
  // added here; users/accounts are already decoupled via the `account` table.
  socialProviders:
    env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
      ? {
          discord: {
            clientId: env.DISCORD_CLIENT_ID,
            clientSecret: env.DISCORD_CLIENT_SECRET,
            // Keep display name + avatar in sync with Discord on every login.
            overrideUserInfoOnSignIn: true,
          },
        }
      : {},
  user: {
    additionalFields: {
      locale: { type: "string", required: false, input: false },
      timezone: { type: "string", required: false, input: false },
      tourCompletedAt: { type: "date", required: false, input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    useSecureCookies: env.APP_URL.startsWith("https://"),
    ipAddress: {
      // Only trust X-Forwarded-For when running behind a known reverse proxy.
      ipAddressHeaders: env.TRUST_PROXY ? ["x-forwarded-for", "x-real-ip"] : [],
    },
  },
  telemetry: { enabled: false },
  plugins: [...(testAuthEnabled ? [testAuthPlugin()] : []), nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;

/** Per-request cached session lookup for Server Components / route handlers. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));
