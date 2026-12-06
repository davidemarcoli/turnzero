import { and, eq } from "drizzle-orm";
import { env } from "@/env";
import { buildIcs } from "@/lib/ics";
import { getSession } from "@/server/auth";
import { db } from "@/server/db";
import { gameSession, groupMember } from "@/server/db/schema";

export async function GET(_req: Request, ctx: RouteContext<"/api/groups/[groupId]/sessions/[sessionId]/ics">) {
  const { groupId, sessionId } = await ctx.params;
  const auth = await getSession();
  if (!auth) return new Response("Unauthorized", { status: 401 });
  const member = await db.query.groupMember.findFirst({
    where: and(eq(groupMember.groupId, groupId), eq(groupMember.userId, auth.user.id)),
  });
  if (!member) return new Response("Not found", { status: 404 });
  const s = await db.query.gameSession.findFirst({
    where: and(eq(gameSession.id, sessionId), eq(gameSession.groupId, groupId)),
    with: { group: true, suggestions: { with: { votes: true } } },
  });
  if (!s || s.status !== "CONFIRMED") return new Response("Not found", { status: 404 });

  const games = [...s.suggestions]
    .sort((a, b) => b.votes.length - a.votes.length)
    .slice(0, 5)
    .map((g) => `• ${g.name}`);
  const url = `${env.APP_URL}/g/${groupId}/sessions/${s.id}`;
  const description = [s.group.name, games.length ? games.join("\n") : null, s.notes, url]
    .filter(Boolean)
    .join("\n\n");

  const ics = buildIcs({
    uid: `${s.id}@turnzero`,
    start: s.startsAt,
    end: s.endsAt,
    summary: s.title,
    location: s.location,
    description,
    url,
    stamp: s.updatedAt,
  });
  const filename = `${s.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "session"}.ics`;
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
      "cache-control": "private, no-store",
    },
  });
}
