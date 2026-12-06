import { expect, test } from "@playwright/test";
import { cell, createGroup, joinGroup, loginAs, newUserPage, paint, trpcMutation, uniqueName, waitSaved } from "./helpers";

const FRIDAY = "2027-02-12";

test.use({ viewport: { width: 1366, height: 900 } });

test("plan a session from a heatmap slot, suggest & vote on games, and save notes", async ({
  page,
  context,
  browser,
}) => {
  await loginAs(context, uniqueName("Host"));
  const groupId = await createGroup(page, uniqueName("Session Group"));
  const guest = await newUserPage(browser, uniqueName("Guest"));
  await joinGroup(context, guest.context, groupId);

  // Both are available Friday 19:00–22:00.
  for (const p of [page, guest.page]) {
    await p.setViewportSize({ width: 1366, height: 900 });
    await p.goto(`/g/${groupId}?date=${FRIDAY}&mode=edit`);
    await paint(p, cell(p, FRIDAY, 19 * 60), cell(p, FRIDAY, 21 * 60 + 30));
    await waitSaved(p);
  }

  // Heatmap → detail → plan session (prefilled with the detected block).
  await page.goto(`/g/${groupId}?date=${FRIDAY}`);
  await cell(page, FRIDAY, 20 * 60).click();
  await expect(page.getByTestId("slot-block")).toContainText("19:00–22:00");
  await page.getByTestId("plan-session").click();
  const dialog = page.getByTestId("session-dialog");
  await expect(dialog.getByLabel("Beginn")).toHaveValue(String(19 * 60));
  await expect(dialog.getByLabel("Ende")).toHaveValue(String(22 * 60));
  await dialog.getByLabel("Titel").fill("Wingspan-Abend");
  await dialog.getByLabel("Ort").fill("Bei Alex");
  await dialog.getByTestId("save-session").click();

  await page.waitForURL(/\/sessions\/[0-9a-f-]+$/);
  const sessionUrl = page.url();
  await expect(page.getByTestId("session-title")).toHaveText("Wingspan-Abend");
  await expect(page.getByTestId("session-status")).toHaveAttribute("data-status", "PROPOSED");
  await expect(page.getByTestId("attendance").getByRole("listitem")).toHaveCount(2);

  // Suggest two games (suggesting implies an upvote).
  for (const name of ["Flügelschlag", "Azul"]) {
    await page.getByTestId("suggest-game").click();
    await page.getByLabel("Spiel", { exact: true }).fill(name);
    await page.getByTestId("add-game").click();
    await expect(page.getByTestId("game-name").filter({ hasText: name })).toBeVisible();
  }

  // Guest votes for Azul → Azul moves to the top with 2 votes.
  await guest.page.goto(sessionUrl);
  const azul = guest.page.getByTestId("game-item").filter({ hasText: "Azul" });
  await azul.getByTestId("vote-game").click();
  await expect(azul.getByTestId("vote-count")).toHaveText("2");
  await expect(azul.getByTestId("vote-game")).toHaveAttribute("aria-pressed", "true");
  await guest.page.reload();
  await expect(guest.page.getByTestId("game-name").first()).toHaveText("Azul");
  // Toggle off and on again.
  await guest.page.getByTestId("game-item").filter({ hasText: "Azul" }).getByTestId("vote-game").click();
  await expect(guest.page.getByTestId("game-item").filter({ hasText: "Azul" }).getByTestId("vote-count")).toHaveText("1");
  await guest.page.getByTestId("game-item").filter({ hasText: "Azul" }).getByTestId("vote-game").click();
  await expect(guest.page.getByTestId("game-item").filter({ hasText: "Azul" }).getByTestId("vote-count")).toHaveText("2");

  // Notes: snacks + markdown list.
  await guest.page.getByTestId("snack-input").fill("Chips");
  await guest.page.getByTestId("add-snack").click();
  await expect(guest.page.getByTestId("snack-list")).toContainText("Chips");
  await guest.page.getByTestId("notes-input").fill("- Würfel mitbringen\n- Pünktlich starten");
  await guest.page.getByTestId("save-notes").click();
  await expect(guest.page.getByTestId("notes-preview").getByRole("listitem")).toHaveCount(2);

  // Owner sees everything, confirms and downloads the .ics.
  await page.reload();
  await expect(page.getByTestId("game-name").first()).toHaveText("Azul");
  await expect(page.getByTestId("snack-list")).toContainText("Chips");
  await expect(page.getByTestId("notes-preview")).toContainText("Würfel mitbringen");
  await page.getByTestId("confirm-session").click();
  await expect(page.getByTestId("session-status")).toHaveAttribute("data-status", "CONFIRMED");
  const ics = await page.request.get(await page.getByTestId("download-ics").getAttribute("href").then((h) => h!));
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  const body = await ics.text();
  expect(body).toContain("SUMMARY:Wingspan-Abend");
  expect(body).toContain("DTSTART:20270212T180000Z"); // 19:00 Zurich = 18:00 UTC
  expect(body).toContain("LOCATION:Bei Alex");

  // Confirmed session is highlighted in the week and month view.
  await page.goto(`/g/${groupId}?date=${FRIDAY}`);
  await expect(page.getByTestId("session-overlay")).toHaveAttribute("data-status", "CONFIRMED");
  await page.getByTestId("view-month").click();
  await expect(page.getByTestId(`month-day-${FRIDAY}`)).toHaveClass(/border-session/);

  await guest.context.close();
});

test("day notes are shown on the day header", async ({ page, context }) => {
  await loginAs(context, uniqueName("Notes"));
  const groupId = await createGroup(page, uniqueName("Notes Group"));
  await page.goto(`/g/${groupId}?date=${FRIDAY}`);
  await page.getByTestId(`day-header-${FRIDAY}`).click();
  await page.getByTestId("day-note-input").fill("Feiertag");
  await page.getByTestId("save-day-note").click();
  await expect(page.getByTestId(`day-header-${FRIDAY}`).getByLabel("Note")).toBeVisible();
  await page.reload();
  await page.getByTestId(`day-header-${FRIDAY}`).click();
  await expect(page.getByTestId("day-note-input")).toHaveValue("Feiertag");
});

test("members cannot confirm sessions and webhook URLs are validated", async ({ page, context, browser }) => {
  await loginAs(context, uniqueName("Admin"));
  const groupId = await createGroup(page, uniqueName("Perm Group"));
  const member = await newUserPage(browser, uniqueName("Member"));
  await joinGroup(context, member.context, groupId);

  const res = await member.context.request.post("/api/trpc/session.create", {
    data: {
      json: { groupId, title: "x", status: "CONFIRMED", startsAt: "2027-02-12T18:00:00.000Z", endsAt: "2027-02-12T20:00:00.000Z" },
      meta: { values: { startsAt: ["Date"], endsAt: ["Date"] } },
    },
    headers: { origin: "http://localhost:3210" },
  });
  expect(res.status()).toBe(403);

  const bad = await context.request.post("/api/trpc/group.updateWebhook", {
    data: { json: { groupId, url: "https://example.com/hook", events: [] } },
    headers: { origin: "http://localhost:3210" },
  });
  expect(bad.status()).toBe(400);
  await trpcMutation(context, "group.updateWebhook", {
    groupId,
    url: "https://discord.com/api/webhooks/123/abc",
    events: ["confirmed"],
  });
  await member.context.close();
});
