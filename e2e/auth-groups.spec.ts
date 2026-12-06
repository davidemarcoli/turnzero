import { expect, test } from "@playwright/test";
import { createGroup, loginAs, newUserPage, uniqueName } from "./helpers";

test("unauthenticated users are redirected to the login page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Mit Discord fortfahren" })).toBeVisible();
});

test("sign in, create a group and see it in the switcher", async ({ page, context }) => {
  await loginAs(context, uniqueName("Alice"));
  const groupName = uniqueName("Meeples");
  await createGroup(page, groupName);
  await expect(page.getByTestId("group-title")).toHaveText(groupName);
  await page.getByTestId("group-switcher").click();
  await expect(page.getByRole("menuitem", { name: groupName })).toBeVisible();
});

test("language defaults to German and can be switched to English", async ({ page, context }) => {
  await loginAs(context, uniqueName("Lang"));
  await page.goto("/groups/new");
  await expect(page.getByRole("heading", { name: "Gruppe erstellen" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");

  await page.getByTestId("user-menu").click();
  await page.getByTestId("language-menu").click();
  await page.getByTestId("locale-en").click();

  await expect(page.getByRole("heading", { name: "Create a group" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  // Persisted in the profile: survives a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Create a group" })).toBeVisible();
});

test("invite link lets a second user join the group", async ({ page, context, browser }) => {
  await loginAs(context, uniqueName("Owner"));
  const groupName = uniqueName("Invite Group");
  const groupId = await createGroup(page, groupName);

  await page.goto(`/g/${groupId}/settings`);
  await page.getByTestId("create-invite").click();
  const tokenText = await page.getByTestId("invite-token").first().textContent();
  const invitePath = tokenText!.trim();
  expect(invitePath).toMatch(/^\/invite\//);

  const bob = await newUserPage(browser, uniqueName("Bob"));
  await bob.page.goto(invitePath);
  await bob.page.getByTestId("accept-invite").click();
  await bob.page.waitForURL(`**/g/${groupId}`);
  await expect(bob.page.getByTestId("group-title")).toHaveText(groupName);

  await page.reload();
  await expect(page.getByTestId("member-list").getByRole("listitem")).toHaveCount(2);
  await bob.context.close();
});
