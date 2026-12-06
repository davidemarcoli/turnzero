import "server-only";
import { asc, count, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { APP_NAME } from "@/config/app";
import { env } from "@/env";
import { isLocale } from "@/i18n/config";
import {
  buildSessionWebhookPayload,
  buildTestPayload,
  deliverWebhook,
  type DeliveryResult,
  type SessionEventKind,
  type WebhookLocale,
} from "@/lib/discord";
import { db } from "@/server/db";
import { gameSession, gameSuggestion, gameVote, group, groupMember, user } from "@/server/db/schema";
import { instantsBetween, loadAvailability } from "./availability";

async function actorInfo(actorId: string | null): Promise<{ name: string | null; locale: WebhookLocale }> {
  if (!actorId) return { name: null, locale: "de" };
  const u = await db.query.user.findFirst({ where: eq(user.id, actorId), columns: { name: true, locale: true } });
  return { name: u?.name ?? null, locale: isLocale(u?.locale) ? u.locale : "de" };
}

async function recordResult(groupId: string, result: DeliveryResult) {
  await db
    .update(group)
    .set({ webhookLastError: result.ok ? null : `${new Date().toISOString()} – ${result.error}` })
    .where(eq(group.id, groupId));
}

export async function sendSessionWebhook(sessionId: string, event: SessionEventKind, actorId: string | null) {
  const session = await db.query.gameSession.findFirst({ where: eq(gameSession.id, sessionId), with: { host: true } });
  if (!session) return;
  const g = await db.query.group.findFirst({ where: eq(group.id, session.groupId) });
  if (!g?.webhookUrl || !g.webhookEvents.includes(event)) return;

  const members = await db
    .select({ id: user.id, name: user.name })
    .from(groupMember)
    .innerJoin(user, eq(user.id, groupMember.userId))
    .where(eq(groupMember.groupId, g.id))
    .orderBy(asc(user.name));
  const instants = instantsBetween(session.startsAt.getTime(), session.endsAt.getTime());
  const availability = await loadAvailability(
    db,
    members.map((m) => m.id),
    instants,
  );
  const attendees = { yes: [] as string[], maybe: [] as string[] };
  for (const m of members) {
    const states = availability.get(m.id)?.states ?? [];
    if (states.length && states.every((s) => s === "YES")) attendees.yes.push(m.name);
    else if (states.length && states.every((s) => s === "YES" || s === "MAYBE")) attendees.maybe.push(m.name);
  }

  const suggestions = await db
    .select({ id: gameSuggestion.id, name: gameSuggestion.name })
    .from(gameSuggestion)
    .where(eq(gameSuggestion.sessionId, session.id));
  const votes = suggestions.length
    ? await db
        .select({ suggestionId: gameVote.suggestionId, n: count() })
        .from(gameVote)
        .where(inArray(gameVote.suggestionId, suggestions.map((s) => s.id)))
        .groupBy(gameVote.suggestionId)
    : [];
  const topGames = suggestions
    .map((s) => ({ name: s.name, votes: votes.find((v) => v.suggestionId === s.id)?.n ?? 0 }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))
    .slice(0, 3);

  const actor = await actorInfo(actorId);
  const payload = buildSessionWebhookPayload({
    event,
    locale: actor.locale,
    appName: APP_NAME,
    groupName: g.name,
    url: `${env.APP_URL}/g/${g.id}/sessions/${session.id}`,
    session: {
      title: session.title,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      location: session.location,
      hostName: session.host?.name ?? null,
    },
    attendees,
    topGames,
    actorName: actor.name,
  });
  await recordResult(g.id, await deliverWebhook(g.webhookUrl, payload));
}

/**
 * Fire-and-forget: runs after the response is sent, so a slow or failing Discord never blocks
 * (or fails) saving data in the app.
 */
export function notifySession(sessionId: string, event: SessionEventKind, actorId: string | null) {
  const task = () =>
    sendSessionWebhook(sessionId, event, actorId).catch((err) =>
      console.error("[webhook] delivery failed", err),
    );
  try {
    after(task);
  } catch {
    void task();
  }
}

export async function sendTestWebhook(groupId: string, url: string, actorId: string): Promise<DeliveryResult> {
  const g = await db.query.group.findFirst({ where: eq(group.id, groupId), columns: { name: true } });
  const actor = await actorInfo(actorId);
  const result = await deliverWebhook(url, buildTestPayload(APP_NAME, g?.name ?? "", actor.locale), { retries: 0 });
  await recordResult(groupId, result);
  return result;
}
