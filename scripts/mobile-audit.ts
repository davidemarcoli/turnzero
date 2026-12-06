// Mobile layout audit: renders every page/dialog at phone width, reports horizontal overflow and
// saves screenshots. Needs a dev server with ENABLE_TEST_AUTH=1.
// Usage: BASE=http://localhost:3000 OUT=./shots node --experimental-strip-types scripts/mobile-audit.ts
import { chromium, type Page } from "@playwright/test";

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "./shots";
const WIDTH = Number(process.env.WIDTH ?? 375);
const H = { origin: BASE, "content-type": "application/json" };
const DAY = "2026-12-11";

async function audit(page: Page, name: string) {
  await page.waitForTimeout(700);
  const overflow = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const offenders = new Set<string>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 1 || r.left < -1) {
        // Skip elements inside a horizontally scrollable/clipped container.
        let p = el.parentElement;
        let clipped = false;
        while (p) {
          const s = getComputedStyle(p);
          if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) {
            const pr = p.getBoundingClientRect();
            if (pr.right <= vw + 1) clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) {
          const id = el.dataset.testid ? `[data-testid=${el.dataset.testid}]` : "";
          offenders.add(`${el.tagName.toLowerCase()}${id}.${String(el.className).split(" ").slice(0, 3).join(".")} right=${Math.round(r.right)}`);
        }
      }
    }
    return { scroll: document.documentElement.scrollWidth > vw, offenders: [...offenders].slice(0, 6) };
  });
  console.log(`${overflow.scroll || overflow.offenders.length ? "✘" : "✓"} ${name}`, overflow.offenders.join(" | "));
  await page.screenshot({ path: `${OUT}/m-${name}.png` });
}

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: WIDTH, height: 760 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "de-CH",
  timezoneId: "Europe/Zurich",
});
await ctx.request.post(`${BASE}/api/test/login`, { data: { name: `Maximiliane Mustermann ${Date.now() % 1000}` }, headers: H });
const page = await ctx.newPage();
const post = async (path: string, json: unknown) =>
  (await (await ctx.request.post(`${BASE}/api/trpc/${path}`, { data: { json }, headers: H })).json()).result?.data?.json;

await page.goto(`${BASE}/login`);
await audit(page, "home-redirect");
await page.goto(`${BASE}/groups/new`);
await audit(page, "group-new");
const { id: groupId } = await post("group.create", { name: "Donnerstags-Meeples Brettspielrunde" });
const session = await ctx.request.post(`${BASE}/api/trpc/session.create`, {
  data: {
    json: { groupId, title: "Freitagsrunde mit langem Titel", startsAt: "2026-12-11T17:00:00.000Z", endsAt: "2026-12-11T22:00:00.000Z", location: "Bei Alex in der Wohnung" },
    meta: { values: { startsAt: ["Date"], endsAt: ["Date"] } },
  },
  headers: H,
});
const sessionId = (await session.json()).result.data.json.id;
await post("session.suggestGame", { groupId, sessionId, name: "Flügelschlag: Europa-Erweiterung", minPlayers: 1, maxPlayers: 5, playtimeMin: 70, url: "https://boardgamegeek.com/boardgame/266192" });

const cal = `${BASE}/g/${groupId}?date=${DAY}`;
await page.goto(cal);
await audit(page, "calendar-heatmap");
await page.locator(`[data-date="${DAY}"][data-min="1140"]`).click();
await audit(page, "calendar-detail-sheet");
await page.goto(`${cal}&view=month`);
await audit(page, "calendar-month");
await page.goto(`${cal}&mode=edit`);
await audit(page, "calendar-edit");
await page.getByTestId("brush-YES").click();
await audit(page, "calendar-edit-paint");
await page.getByTestId("open-rules").first().click();
await audit(page, "rules-dialog");
await page.getByTestId("add-rule").click();
await audit(page, "rules-editor");
await page.goto(cal);
await page.waitForTimeout(1500);
await page.getByTestId("new-session").click();
await page.getByTestId("session-dialog").waitFor();
await audit(page, "session-dialog");
await page.goto(cal);
await page.getByTestId(`day-header-${DAY}`).click();
await audit(page, "day-note-dialog");
await page.goto(`${BASE}/g/${groupId}/sessions`);
await audit(page, "sessions-list");
await page.goto(`${BASE}/g/${groupId}/sessions/${sessionId}`);
await audit(page, "session-detail");
await page.getByTestId("suggest-game").click();
await audit(page, "session-game-form");
await page.goto(`${BASE}/g/${groupId}/settings`);
await audit(page, "settings");
await page.goto(`${BASE}/`);
await audit(page, "home");
await page.getByTestId("user-menu").click();
await audit(page, "user-menu");
await browser.close();
