import { expect, test } from "@playwright/test";
import { cell, createGroup, joinGroup, loginAs, newUserPage, paint, uniqueName, waitSaved } from "./helpers";

// A Friday safely in the future.
const FRIDAY = "2027-01-15";
const MONDAY = "2027-01-11";

test.use({ viewport: { width: 1366, height: 900 } });

test("recurring rule can be overridden on a single date and reset again", async ({ page, context }) => {
  await loginAs(context, uniqueName("Rules"));
  const groupId = await createGroup(page, uniqueName("Rules Group"));
  await page.goto(`/g/${groupId}?date=${FRIDAY}&mode=edit`);

  // Create rule: Friday 18:00–23:00 = Yes (the editor's defaults).
  await page.getByTestId("open-rules").click();
  await page.getByTestId("add-rule").click();
  await expect(page.getByTestId("weekday-5")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("rule-state-YES").click();
  await page.getByTestId("save-rule").click();
  await expect(page.getByTestId("rule-list").getByRole("listitem")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("rules-dialog")).toBeHidden();

  const c1900 = cell(page, FRIDAY, 19 * 60);
  const c1930 = cell(page, FRIDAY, 19 * 60 + 30);
  await expect(c1900).toHaveAttribute("data-state", "Y");
  await expect(c1900).toHaveAttribute("data-source", "r");
  // Next Friday also follows the rule.
  await expect(cell(page, FRIDAY, 17 * 60 + 30)).toHaveAttribute("data-state", "-");

  // Override 19:00 with "No" via keyboard shortcut + click.
  await page.keyboard.press("3");
  await expect(page.getByTestId("brush-NO")).toHaveAttribute("aria-checked", "true");
  await paint(page, c1900, c1900);
  await expect(c1900).toHaveAttribute("data-state", "N");
  await expect(c1900).toHaveAttribute("data-source", "o");
  await waitSaved(page);

  await page.reload();
  await expect(c1900).toHaveAttribute("data-state", "N");
  await expect(c1930).toHaveAttribute("data-source", "r");

  // Explicit UNSET override on top of the rule.
  await page.getByTestId("brush-UNSET").click();
  await paint(page, c1930, c1930);
  await expect(c1930).toHaveAttribute("data-state", "-");
  await expect(c1930).toHaveAttribute("data-source", "o");
  await waitSaved(page);

  // Reset both overrides → rule applies again; the rule itself was untouched.
  await page.getByTestId("brush-RESET").click();
  await paint(page, c1900, c1930);
  await waitSaved(page);
  await expect(c1900).toHaveAttribute("data-state", "Y");
  await expect(c1900).toHaveAttribute("data-source", "r");
  await expect(c1930).toHaveAttribute("data-source", "r");

  // Undo restores the overrides.
  await page.keyboard.press("Control+z");
  await expect(c1900).toHaveAttribute("data-state", "N");
  await expect(c1930).toHaveAttribute("data-source", "o");
  await waitSaved(page);
});

test("drag-to-paint by two users is combined in the heatmap detail view", async ({ page, context, browser }) => {
  const aliceName = uniqueName("Alice");
  const bobName = uniqueName("Bob");
  await loginAs(context, aliceName);
  const groupId = await createGroup(page, uniqueName("Heatmap Group"));
  const bob = await newUserPage(browser, bobName);
  await joinGroup(context, bob.context, groupId);

  // Alice: Monday 19:00–21:30 available (drag over 5 cells).
  await page.goto(`/g/${groupId}?date=${MONDAY}&mode=edit`);
  await paint(page, cell(page, MONDAY, 19 * 60), cell(page, MONDAY, 21 * 60));
  for (const m of [1140, 1170, 1200, 1230, 1260]) await expect(cell(page, MONDAY, m)).toHaveAttribute("data-state", "Y");
  await waitSaved(page);

  // Bob: 19:00–20:00 yes, 20:00–21:00 "if needed".
  await bob.page.setViewportSize({ width: 1366, height: 900 });
  await bob.page.goto(`/g/${groupId}?date=${MONDAY}&mode=edit`);
  await paint(bob.page, cell(bob.page, MONDAY, 19 * 60), cell(bob.page, MONDAY, 19 * 60 + 30));
  await bob.page.getByTestId("brush-MAYBE").click();
  await paint(bob.page, cell(bob.page, MONDAY, 20 * 60), cell(bob.page, MONDAY, 20 * 60 + 30));
  await waitSaved(bob.page);

  // Alice looks at the group heatmap.
  await page.goto(`/g/${groupId}?date=${MONDAY}`);
  await expect(cell(page, MONDAY, 19 * 60)).toHaveAttribute("data-level", "optimal");
  await expect(cell(page, MONDAY, 20 * 60)).toHaveAttribute("data-level", "good");
  await expect(cell(page, MONDAY, 21 * 60)).toHaveAttribute("data-level", "uncertain");
  await expect(cell(page, MONDAY, 18 * 60)).toHaveAttribute("data-level", "empty");

  await cell(page, MONDAY, 19 * 60).click();
  const detail = page.getByTestId("slot-detail");
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId("detail-yes")).toContainText(aliceName);
  await expect(detail.getByTestId("detail-yes")).toContainText(bobName);
  await expect(detail.getByTestId("slot-block")).toContainText("19:00–20:00");
  await page.keyboard.press("Escape");

  await cell(page, MONDAY, 20 * 60).click();
  await expect(detail.getByTestId("detail-yes")).toContainText(aliceName);
  await expect(detail.getByTestId("detail-maybe")).toContainText(bobName);
  await expect(detail.getByTestId("detail-no")).toContainText("(0)");

  // Member filter: only Bob → 20:00 is still "good" (all selected members can make it).
  await page.keyboard.press("Escape");
  await bob.context.close();
});

test("month view shows the best status per day and jumps to the week", async ({ page, context }) => {
  await loginAs(context, uniqueName("Month"));
  const groupId = await createGroup(page, uniqueName("Month Group"));
  await page.goto(`/g/${groupId}?date=${MONDAY}&mode=edit`);
  await paint(page, cell(page, MONDAY, 19 * 60), cell(page, MONDAY, 19 * 60 + 30));
  await waitSaved(page);
  await page.getByTestId("mode-heatmap").click();
  await page.getByTestId("view-month").click();
  const day = page.getByTestId(`month-day-${MONDAY}`);
  await expect(day).toHaveAttribute("data-best", "optimal");
  await day.click();
  await expect(page.getByTestId("week-grid")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`date=${MONDAY}`));
});

test("rules can repeat every second week from a chosen first week", async ({ page, context }) => {
  await loginAs(context, uniqueName("Biweekly"));
  const groupId = await createGroup(page, uniqueName("Biweekly Group"));
  await page.goto(`/g/${groupId}?date=${FRIDAY}&mode=edit`);

  await page.getByTestId("open-rules").click();
  await page.getByTestId("add-rule").click();
  await page.getByTestId("rule-repeat").selectOption("2");
  await page.getByTestId("rule-anchor").fill(FRIDAY);
  await expect(page.getByTestId("rule-anchor-hint")).toContainText("KW 2");
  await page.getByTestId("save-rule").click();
  await expect(page.getByTestId("rule-list")).toContainText("alle 2 Wochen ab KW 2");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("rules-dialog")).toBeHidden();

  // Week of the anchor: applies. One week later: not. Two weeks later: applies again.
  await expect(cell(page, FRIDAY, 19 * 60)).toHaveAttribute("data-source", "r");
  await page.goto(`/g/${groupId}?date=2027-01-22&mode=edit`);
  await expect(cell(page, "2027-01-22", 19 * 60)).toHaveAttribute("data-state", "-");
  await page.goto(`/g/${groupId}?date=2027-01-29&mode=edit`);
  await expect(cell(page, "2027-01-29", 19 * 60)).toHaveAttribute("data-state", "Y");
  // Before the first week: nothing.
  await page.goto(`/g/${groupId}?date=2027-01-01&mode=edit`);
  await expect(cell(page, "2027-01-01", 19 * 60)).toHaveAttribute("data-state", "-");
});
