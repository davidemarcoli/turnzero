import "server-only";
import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  DATABASE_URL: z.string().default("file:./data/turnzero.db"),
  AUTH_SECRET: z.string().min(16).default("dev-secret-change-me-please-0123456789"),
  DISCORD_CLIENT_ID: z.string().default(""),
  DISCORD_CLIENT_SECRET: z.string().default(""),
  DEFAULT_TIMEZONE: z.string().default("Europe/Zurich"),
  TRUST_PROXY: bool,
  ENABLE_TEST_AUTH: bool,
});

export const env = schema.parse(process.env);

if (env.NODE_ENV === "production" && env.AUTH_SECRET.startsWith("dev-secret")) {
  console.warn("[turnzero] AUTH_SECRET is not set – using an insecure development secret.");
}

/**
 * The test-only login is available only when explicitly enabled AND not in a production build.
 * `next build` always inlines NODE_ENV=production, so this is statically false in the Docker image.
 */
export const testAuthEnabled = process.env.NODE_ENV !== "production" && env.ENABLE_TEST_AUTH;
