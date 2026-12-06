import { describe, expect, it, vi } from "vitest";
import {
  buildSessionWebhookPayload,
  deliverWebhook,
  EVENT_COLORS,
  isDiscordWebhookUrl,
  type SessionWebhookInput,
} from "./discord";

const base: SessionWebhookInput = {
  event: "confirmed",
  locale: "de",
  appName: "TurnZero",
  groupName: "Meeples",
  url: "https://games.example.com/g/1/sessions/2",
  session: {
    title: "Freitagsrunde",
    startsAt: new Date(Date.UTC(2026, 11, 11, 17)),
    endsAt: new Date(Date.UTC(2026, 11, 11, 22)),
    location: "Bei Alex",
    hostName: "Alex",
  },
  attendees: { yes: ["Alex", "Bea"], maybe: ["Chris"] },
  topGames: [
    { name: "Catan", votes: 3 },
    { name: "Azul", votes: 1 },
  ],
};

describe("buildSessionWebhookPayload", () => {
  it("builds a confirmed embed with all details", () => {
    const p = buildSessionWebhookPayload(base);
    const e = p.embeds[0];
    expect(p.username).toBe("TurnZero");
    expect(p.allowed_mentions.parse).toEqual([]);
    expect(e.title).toBe("Spieleabend bestätigt: Freitagsrunde");
    expect(e.color).toBe(EVENT_COLORS.confirmed);
    expect(e.url).toBe(base.url);
    const fields = Object.fromEntries(e.fields.map((f) => [f.name, f.value]));
    expect(fields["Wann"]).toBe(`<t:${base.session.startsAt.getTime() / 1000}:F> – <t:${base.session.endsAt.getTime() / 1000}:t> (<t:${base.session.startsAt.getTime() / 1000}:R>)`);
    expect(fields["Wo"]).toBe("Bei Alex");
    expect(fields["Dabei (2)"]).toBe("Alex, Bea");
    expect(fields["Wenn's sein muss (1)"]).toBe("Chris");
    expect(fields["Top-Spiele"]).toBe("1. **Catan** – 3 Stimmen\n2. **Azul** – 1 Stimme");
  });

  it("uses status colors and omits attendees/games for cancellations", () => {
    const p = buildSessionWebhookPayload({ ...base, event: "cancelled", locale: "en" });
    expect(p.embeds[0].color).toBe(EVENT_COLORS.cancelled);
    expect(p.embeds[0].title).toBe("Game night cancelled: Freitagsrunde");
    expect(p.embeds[0].fields.map((f) => f.name)).toEqual(["When", "Where", "Host"]);
  });

  it("handles missing optional data and truncates long titles", () => {
    const p = buildSessionWebhookPayload({
      ...base,
      event: "proposed",
      session: { ...base.session, title: "x".repeat(400), location: null, hostName: null },
      attendees: { yes: [], maybe: [] },
      topGames: [],
    });
    expect(p.embeds[0].title.length).toBe(256);
    expect(p.embeds[0].fields).toHaveLength(1);
  });
});

describe("isDiscordWebhookUrl", () => {
  it("accepts discord webhook URLs only", () => {
    expect(isDiscordWebhookUrl("https://discord.com/api/webhooks/123/abc-DEF_1")).toBe(true);
    expect(isDiscordWebhookUrl("https://canary.discord.com/api/webhooks/123/abc")).toBe(true);
    expect(isDiscordWebhookUrl("https://discordapp.com/api/v10/webhooks/123/abc")).toBe(true);
    expect(isDiscordWebhookUrl("http://discord.com/api/webhooks/123/abc")).toBe(false);
    expect(isDiscordWebhookUrl("https://evil.com/api/webhooks/123/abc")).toBe(false);
    expect(isDiscordWebhookUrl("https://discord.com.evil.com/api/webhooks/1/a")).toBe(false);
  });
});

describe("deliverWebhook", () => {
  const sleep = vi.fn(async () => {});
  const res = (status: number, headers: Record<string, string> = {}) =>
    new Response(status === 204 ? null : "err", { status, headers });

  it("succeeds on first try", async () => {
    const f = vi.fn(async () => res(204));
    expect(await deliverWebhook("https://x", {}, { fetch: f as never, sleep })).toEqual({ ok: true, attempts: 1 });
    expect(f).toHaveBeenCalledOnce();
  });

  it("retries on 5xx and network errors, then succeeds", async () => {
    const f = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(res(502))
      .mockResolvedValueOnce(res(204));
    expect(await deliverWebhook("https://x", {}, { fetch: f, sleep })).toEqual({ ok: true, attempts: 3 });
  });

  it("does not retry client errors", async () => {
    const f = vi.fn(async () => res(404));
    const r = await deliverWebhook("https://x", {}, { fetch: f as never, sleep });
    expect(r).toMatchObject({ ok: false, attempts: 1 });
    expect(!r.ok && r.error).toContain("HTTP 404");
  });

  it("respects retry-after on 429", async () => {
    const s = vi.fn(async () => {});
    const f = vi.fn().mockResolvedValueOnce(res(429, { "retry-after": "2" })).mockResolvedValueOnce(res(204));
    expect(await deliverWebhook("https://x", {}, { fetch: f, sleep: s })).toEqual({ ok: true, attempts: 2 });
    expect(s).toHaveBeenCalledWith(2000);
  });

  it("gives up after retries and never throws", async () => {
    const f = vi.fn(async () => {
      throw new Error("boom");
    });
    const r = await deliverWebhook("https://x", {}, { fetch: f as never, sleep, retries: 2 });
    expect(r).toEqual({ ok: false, attempts: 3, error: "Error: boom" });
    expect(f).toHaveBeenCalledTimes(3);
  });
});
