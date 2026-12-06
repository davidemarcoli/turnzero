import { expect, test } from "@playwright/test";
import { createGroup, loginAs, uniqueName } from "./helpers";

test("first visit shows the calendar walkthrough once, and it can be restarted", async ({ page, context }) => {
  test.skip(test.info().project.name !== "desktop", "desktop flow");
  await page.setViewportSize({ width: 1366, height: 900 });
  await loginAs(context, uniqueName("Tour"), { tour: true });
  const groupId = await createGroup(page, uniqueName("Tour Group"));

  const popover = page.locator(".driver-popover");
  const title = popover.locator(".driver-popover-title");
  const next = popover.locator(".driver-popover-next-btn");

  await expect(title).toHaveText(/Willkommen bei TurnZero/);
  await expect(popover.locator(".driver-popover-progress-text")).toHaveText("1 von 7");
  await next.click();
  await expect(title).toHaveText("Die Gruppen-Heatmap");
  await next.click();
  await expect(title).toHaveText("Deine Verfügbarkeit");
  await next.click();
  // The tour switched to "my availability" and highlights the brushes.
  await expect(title).toHaveText("Zeiten einmalen");
  await expect(page).toHaveURL(/mode=edit/);
  await expect(page.locator('[data-tour="brushes"]')).toHaveClass(/driver-active-element/);
  await expect(popover.locator(".driver-popover-prev-btn")).toBeHidden();
  await next.click();
  await expect(title).toHaveText("Wiederkehrende Zeiten");
  await next.click();
  await expect(title).toHaveText("Spieleabend planen");
  await next.click();
  await expect(title).toHaveText("Alles bereit! 🎲");
  await next.click();
  await expect(popover).toBeHidden();

  // Completion is stored on the user – no tour after reload or on another group page.
  await page.goto(`/g/${groupId}`);
  await expect(page.getByTestId("week-grid")).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(popover).toBeHidden();

  // "?" restarts it; closing works via Escape.
  await page.getByTestId("start-tour").click();
  await expect(title).toHaveText(/Willkommen bei TurnZero/);
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
});

test("@mobile walkthrough points to paint mode on touch devices", async ({ page, context }) => {
  test.skip(test.info().project.name !== "mobile", "mobile only");
  await loginAs(context, uniqueName("TourMobile"), { tour: true });
  await createGroup(page, uniqueName("Tour Mobile Group"));
  const popover = page.locator(".driver-popover");
  const next = popover.locator(".driver-popover-next-btn");
  await expect(popover).toBeVisible();
  await next.click();
  await next.click();
  await next.click();
  await expect(popover.locator(".driver-popover-description")).toContainText("Pinsel");
  await expect(page.getByTestId("paint-dock").locator('[data-tour="brushes"]')).toHaveClass(/driver-active-element/);
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
});
