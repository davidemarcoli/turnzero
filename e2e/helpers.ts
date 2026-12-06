import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? 3210}`;

let counter = 0;
/** Unique-per-run test user name, so tests never collide. */
export function uniqueName(base: string) {
  return `${base} ${Date.now().toString(36)}${counter++}`;
}

/** Signs a browser context in via the test-only auth endpoint. */
export async function loginAs(context: BrowserContext, name: string, opts: { tour?: boolean } = {}) {
  const res = await context.request.post("/api/test/login", { data: { name, ...opts }, headers: { origin: BASE_URL } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as { userId: string };
}

export async function newUserPage(browser: Browser, name: string): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  await loginAs(context, name);
  const page = await context.newPage();
  return { page, context };
}

export async function createGroup(page: Page, name: string) {
  await page.goto("/groups/new");
  await page.getByLabel(/Gruppenname|Group name/).fill(name);
  await page.getByRole("button", { name: /Gruppe erstellen|Create group/ }).click();
  await page.waitForURL(/\/g\/[0-9a-f-]+$/);
  return page.url().split("/g/")[1];
}

/** Calls a tRPC mutation with the context's cookies. */
export async function trpcMutation<T = unknown>(context: BrowserContext, path: string, input: unknown): Promise<T> {
  const res = await context.request.post(`/api/trpc/${path}`, {
    data: { json: input },
    headers: { origin: BASE_URL },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).result.data.json as T;
}

/** Creates an invite via API and lets `other` join. */
export async function joinGroup(owner: BrowserContext, other: BrowserContext, groupId: string) {
  const inv = await trpcMutation<{ token: string }>(owner, "group.createInvite", {
    groupId,
    expiresInDays: null,
    maxUses: null,
  });
  await trpcMutation(other, "group.acceptInvite", { token: inv.token });
}

export const cell = (page: Page, date: string, minutes: number) =>
  page.locator(`[data-date="${date}"][data-min="${minutes}"]`);

/** Mouse drag from one cell to another (inclusive rectangle). */
export async function paint(page: Page, from: ReturnType<typeof cell>, to: ReturnType<typeof cell>) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2 + b.width / 2, (a.y + b.y) / 2 + b.height / 2, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
}

export async function waitSaved(page: Page) {
  await expect(page.getByTestId("save-status").first()).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
}
