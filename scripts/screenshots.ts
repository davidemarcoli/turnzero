// Seeds a demo group against a running dev server (ENABLE_TEST_AUTH=1) and captures screenshots.
// Usage: BASE=http://localhost:3000 OUT=./shots node --experimental-strip-types scripts/screenshots.ts
import { chromium, devices, type BrowserContext } from "@playwright/test";

const BASE = process.env.BASE ?? "http://localhost:3123";
const OUT = process.env.OUT!;
const H = { origin: BASE, "content-type": "application/json" };

async function main() {
  const browser = await chromium.launch();
  const users = ["Alice", "Bob", "Carla", "Dan"];
  const ctxs: BrowserContext[] = [];
  for (const name of users) {
    const ctx = await browser.newContext({ locale: "de-CH", timezoneId: "Europe/Zurich", colorScheme: process.env.DARK ? "dark" : "light" });
    const r = await ctx.request.post(`${BASE}/api/test/login`, { data: { name: `${name} Shot` }, headers: H });
    if (!r.ok()) throw new Error(await r.text());
    ctxs.push(ctx);
  }
  const [alice] = ctxs;
  // group
  const g = await alice.request.post(`${BASE}/api/trpc/group.create`, { data: { json: { name: "Brettspielrunde" } }, headers: H });
  const groupId = (await g.json()).result.data.json.id;
  const inv = await alice.request.post(`${BASE}/api/trpc/group.createInvite`, { data: { json: { groupId, expiresInDays: null, maxUses: null } }, headers: H });
  const token = (await inv.json()).result.data.json.token;
  for (const ctx of ctxs.slice(1)) await ctx.request.post(`${BASE}/api/trpc/group.acceptInvite`, { data: { json: { token } }, headers: H });
  // rules: Fri evening YES for all, some MAYBE/NO
  const FRI = 1 << 4, SAT = 1 << 5, WEEKDAYS = 0b0001111;
  const rule = (ctx: (typeof ctxs)[number], weekdays: number, startMin: number, endMin: number, state: string) =>
    ctx.request.post(`${BASE}/api/trpc/availability.createRule`, {
      data: { json: { timezone: "Europe/Zurich", weekdays, startMin, endMin, state, validFrom: null, validUntil: null, paused: false } },
      headers: H,
    });
  for (const [i, ctx] of ctxs.entries()) {
    await rule(ctx, FRI, 18 * 60, 23 * 60 + 30, i === 3 ? "MAYBE" : "YES");
    await rule(ctx, SAT, 14 * 60, 22 * 60, i % 2 ? "YES" : "MAYBE");
    if (i < 3) await rule(ctx, WEEKDAYS, 8 * 60, 17 * 60 + 30, "NO");
    if (i === 1) await rule(ctx, WEEKDAYS, 19 * 60, 22 * 60, "YES");
  }
  const shot = async (ctx: (typeof ctxs)[number], path: string, file: string, mobile = false) => {
    const page = await (mobile
      ? (await browser.newContext({ ...devices["Pixel 7"], locale: "de-CH", timezoneId: "Europe/Zurich", storageState: await ctx.storageState() })).newPage()
      : ctx.newPage());
    if (!mobile) await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${file}.png` });
    return page;
  };
  const p = await shot(alice, `/g/${groupId}?date=2026-12-11`, "week-heatmap");
  await p.locator('[data-date="2026-12-11"][data-min="1140"]').click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/week-detail.png` });
  await shot(alice, `/g/${groupId}?date=2026-12-11&mode=edit`, "week-edit");
  await shot(alice, `/g/${groupId}?date=2026-12-11&view=month`, "month");
  const mp = await shot(alice, `/g/${groupId}?date=2026-12-11`, "mobile-heatmap", true);
  await mp.locator(`[data-date="2026-12-11"][data-min="1140"]`).click();
  await mp.waitForTimeout(700);
  await mp.screenshot({ path: `${OUT}/mobile-detail.png` });
  await shot(alice, `/g/${groupId}?date=2026-12-11&mode=edit`, "mobile-edit", true);
  // A confirmed session with games & notes.
  const sess = await alice.request.post(`${BASE}/api/trpc/session.create`, {
    data: {
      json: { groupId, title: "Freitagsrunde", status: "CONFIRMED", location: "Bei Alice", startsAt: "2026-12-11T17:00:00.000Z", endsAt: "2026-12-11T22:00:00.000Z" },
      meta: { values: { startsAt: ["Date"], endsAt: ["Date"] } },
    },
    headers: H,
  });
  const sessionId = (await sess.json()).result.data.json.id;
  for (const name of ["Flügelschlag", "Azul", "Cascadia"]) {
    await alice.request.post(`${BASE}/api/trpc/session.suggestGame`, { data: { json: { groupId, sessionId, name, minPlayers: 2, maxPlayers: 5, playtimeMin: 45 } }, headers: H });
  }
  await alice.request.post(`${BASE}/api/trpc/session.update`, {
    data: { json: { groupId, sessionId, notes: "- Würfel mitbringen\n- **Pünktlich** starten", snacks: [{ id: "1", userId: null, item: "Chips" }] } },
    headers: H,
  });
  await shot(alice, `/g/${groupId}/sessions/${sessionId}`, "session");
  await shot(alice, `/g/${groupId}/sessions/${sessionId}`, "mobile-session", true);
  await shot(alice, `/g/${groupId}?date=2026-12-11`, "week-with-session");
  console.log("group", groupId);
  await browser.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
