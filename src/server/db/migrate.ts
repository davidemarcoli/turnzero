import "server-only";
import path from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { db } from "./index";

export async function runMigrations() {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  await migrate(db, { migrationsFolder });
}
