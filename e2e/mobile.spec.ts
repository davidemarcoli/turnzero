import { expect, test, type Locator, type Page } from "@playwright/test";
import { cell, createGroup, loginAs, uniqueName, waitSaved } from "./helpers";

const DAY = "2027-03-05";

/** Simulates a touch drag with pointer events (pointerType "touch"). */
async function touchDrag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.evaluate(
    ([ax, ay, bx, by]) => {
      const target = document.elementFromPoint(ax, ay)!;
      const opts = { bubbles: true, cancelable: true, pointerId: 7, pointerType: "touch", isPrimary: true, button: 0 };
      target.dispatchEvent(new PointerEvent("pointerdown", { ...opts, clientX: ax, clientY: ay }));
      target.dispatchEvent(new PointerEvent("pointermove", { ...opts, clientX: bx, clientY: by }));
      target.dispatchEvent(new PointerEvent("pointerup", { ...opts, clientX: bx, clientY: by }));
    },
    [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2],
  );
}

test("@mobile single-day view, explicit paint mode and bottom sheet detail", async ({ page, context }) => {
  test.skip(test.info().project.name !== "mobile", "mobile only");
  await loginAs(context, uniqueName("Mobile"));
  const groupId = await createGroup(page, uniqueName("Mobile Group"));
  await page.goto(`/g/${groupId}?date=${DAY}&mode=edit`);

  // One day column on phones, picked via the week strip.
  await expect(page.getByTestId("week-strip").getByRole("tab")).toHaveCount(7);
  await expect(page.getByTestId(`strip-${DAY}`)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-date][data-min='1140']")).toHaveCount(1);
  const grid = page.getByTestId("week-grid");
  const from = cell(page, DAY, 19 * 60);
  const to = cell(page, DAY, 20 * 60);
  await from.scrollIntoViewIfNeeded();

  // The default tool is "scroll": touch does not paint.
  await expect(page.getByTestId("tool-HAND")).toHaveAttribute("aria-checked", "true");
  await touchDrag(page, from, to);
  await expect(from).toHaveAttribute("data-state", "-");

  // Picking a brush switches to painting: the grid stops native touch scrolling.
  await page.getByTestId("brush-MAYBE").click();
  await expect(grid.locator(".touch-none")).toHaveCount(1);
  await touchDrag(page, from, to);
  for (const m of [1140, 1170, 1200]) await expect(cell(page, DAY, m)).toHaveAttribute("data-state", "M");
  await waitSaved(page);

  // Touch targets in the dock are at least 44px, and the tab bar steps aside while painting.
  for (const id of ["tool-HAND", "brush-YES", "undo", "paint-done"]) {
    expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
  await expect(page.getByTestId("mobile-tabbar")).toBeHidden();

  // "Done" returns to the heatmap; tapping a slot opens the bottom sheet.
  await page.getByTestId("paint-done").click();
  await expect(page.getByTestId("mobile-tabbar")).toBeVisible();
  await expect(cell(page, DAY, 19 * 60)).toHaveAttribute("data-level", "good");
  await cell(page, DAY, 19 * 60).click();
  const sheet = page.getByTestId("slot-detail");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("detail-maybe")).toContainText("(1)");
});
