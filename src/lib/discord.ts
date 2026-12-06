/**
 * Discord webhook payload generation + fault-tolerant delivery. Pure / dependency-injected so it
 * can be unit tested without network access.
 */

export type SessionEventKind = "proposed" | "confirmed" | "cancelled" | "rescheduled";
export type WebhookLocale = "de" | "en";

export type SessionWebhookInput = {
  event: SessionEventKind;
  locale: WebhookLocale;
  appName: string;
  groupName: string;
  url: string;
  session: {
    title: string;
    startsAt: Date;
    endsAt: Date;
    location?: string | null;
    hostName?: string | null;
  };
  /** Members available (YES) / if needed (MAYBE) for the whole session. */
  attendees?: { yes: string[]; maybe: string[] };
  topGames?: { name: string; votes: number }[];
  actorName?: string | null;
};

export const EVENT_COLORS: Record<SessionEventKind, number> = {
  proposed: 0x5865f2,
  confirmed: 0x22c55e,
  cancelled: 0xef4444,
  rescheduled: 0xf59e0b,
};

const STRINGS = {
  de: {
    proposed: "Neuer Spieleabend vorgeschlagen",
    confirmed: "Spieleabend bestätigt",
    cancelled: "Spieleabend abgesagt",
    rescheduled: "Spieleabend verschoben",
    when: "Wann",
    where: "Wo",
    host: "Gastgeber:in",
    attendees: "Dabei",
    maybe: "Wenn's sein muss",
    games: "Top-Spiele",
    votes: (n: number) => (n === 1 ? "1 Stimme" : `${n} Stimmen`),
    by: (n: string) => `von ${n}`,
    open: "In der App öffnen",
  },
  en: {
    proposed: "New game night proposed",
    confirmed: "Game night confirmed",
    cancelled: "Game night cancelled",
    rescheduled: "Game night rescheduled",
    when: "When",
    where: "Where",
    host: "Host",
    attendees: "Attending",
    maybe: "If needed",
    games: "Top games",
    votes: (n: number) => (n === 1 ? "1 vote" : `${n} votes`),
    by: (n: string) => `by ${n}`,
    open: "Open in app",
  },
} as const;

const unix = (d: Date) => Math.floor(d.getTime() / 1000);
const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export type DiscordEmbedField = { name: string; value: string; inline?: boolean };
export type DiscordWebhookPayload = {
  username: string;
  allowed_mentions: { parse: never[] };
  embeds: {
    title: string;
    url: string;
    description?: string;
    color: number;
    fields: DiscordEmbedField[];
    footer?: { text: string };
    timestamp?: string;
  }[];
};

export function buildSessionWebhookPayload(input: SessionWebhookInput): DiscordWebhookPayload {
  const s = STRINGS[input.locale];
  const { session } = input;
  // Discord renders <t:…> timestamps in every reader's own time zone & locale.
  const when = `<t:${unix(session.startsAt)}:F> – <t:${unix(session.endsAt)}:t> (<t:${unix(session.startsAt)}:R>)`;

  const fields: DiscordEmbedField[] = [{ name: s.when, value: when }];
  if (session.location) fields.push({ name: s.where, value: truncate(session.location, 1024), inline: true });
  if (session.hostName) fields.push({ name: s.host, value: truncate(session.hostName, 1024), inline: true });
  if (input.event !== "cancelled" && input.attendees) {
    if (input.attendees.yes.length > 0) {
      fields.push({ name: `${s.attendees} (${input.attendees.yes.length})`, value: truncate(input.attendees.yes.join(", "), 1024) });
    }
    if (input.attendees.maybe.length > 0) {
      fields.push({ name: `${s.maybe} (${input.attendees.maybe.length})`, value: truncate(input.attendees.maybe.join(", "), 1024) });
    }
  }
  if (input.event !== "cancelled" && input.topGames?.length) {
    fields.push({
      name: s.games,
      value: truncate(
        input.topGames
          .slice(0, 5)
          .map((g, i) => `${i + 1}. **${g.name}** – ${s.votes(g.votes)}`)
          .join("\n"),
        1024,
      ),
    });
  }

  return {
    username: input.appName,
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: truncate(`${s[input.event]}: ${session.title}`, 256),
        url: input.url,
        description: `**${input.groupName}**${input.actorName ? ` · ${s.by(input.actorName)}` : ""}\n[${s.open}](${input.url})`,
        color: EVENT_COLORS[input.event],
        fields: fields.slice(0, 25),
        footer: { text: input.appName },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export function buildTestPayload(appName: string, groupName: string, locale: WebhookLocale): DiscordWebhookPayload {
  return {
    username: appName,
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: locale === "de" ? "Test-Nachricht ✅" : "Test message ✅",
        url: "https://discord.com",
        description:
          locale === "de"
            ? `Der Webhook für **${groupName}** funktioniert.`
            : `The webhook for **${groupName}** is working.`,
        color: EVENT_COLORS.confirmed,
        fields: [],
        footer: { text: appName },
      },
    ],
  };
}

const WEBHOOK_URL = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+$/;
export const isDiscordWebhookUrl = (url: string) => WEBHOOK_URL.test(url);

export type DeliveryResult = { ok: true; attempts: number } | { ok: false; attempts: number; error: string };

/**
 * POSTs the payload with a timeout and retries (5xx / 429 / network errors). Never throws.
 */
export async function deliverWebhook(
  url: string,
  payload: unknown,
  opts: {
    fetch?: typeof fetch;
    timeoutMs?: number;
    retries?: number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<DeliveryResult> {
  const doFetch = opts.fetch ?? fetch;
  const retries = opts.retries ?? 2;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let lastError = "unknown error";

  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      const res = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
      });
      if (res.ok) return { ok: true, attempts: attempt };
      const body = (await res.text().catch(() => "")).slice(0, 200);
      lastError = `HTTP ${res.status}${body ? `: ${body}` : ""}`;
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get("retry-after") ?? "1");
        await sleep(Math.min(Number.isFinite(retryAfter) ? retryAfter * 1000 : 1000, 5000));
        continue;
      }
      if (res.status < 500) return { ok: false, attempts: attempt, error: lastError };
    } catch (err) {
      lastError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    }
    if (attempt <= retries) await sleep(500 * attempt);
  }
  return { ok: false, attempts: retries + 1, error: lastError };
}
