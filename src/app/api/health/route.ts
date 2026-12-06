import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.run(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch (err) {
    return Response.json({ status: "error", error: String(err) }, { status: 503 });
  }
}
