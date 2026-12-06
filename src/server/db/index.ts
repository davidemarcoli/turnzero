import "server-only";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { env } from "@/env";
import * as schema from "./schema";

function ensureDir(url: string) {
  if (!url.startsWith("file:")) return;
  const path = url.slice("file:".length);
  if (path && path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
}

function createDbClient(): Client {
  ensureDir(env.DATABASE_URL);
  const client = createClient({ url: env.DATABASE_URL });
  // Single local connection: these apply to every subsequent statement.
  void client
    .executeMultiple(
      "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;",
    )
    .catch((err) => console.error("[db] failed to apply pragmas", err));
  return client;
}

const globalForDb = globalThis as unknown as { __turnzeroDb?: Client };
export const client = globalForDb.__turnzeroDb ?? createDbClient();
if (process.env.NODE_ENV !== "production") globalForDb.__turnzeroDb = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
export { schema };
