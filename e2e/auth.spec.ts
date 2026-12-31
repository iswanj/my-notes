import { expect, test } from "@playwright/test";

test.describe("unauthenticated auth flows", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("A1: login screen on /", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("button", { name: "Continue with GitHub" }),
    ).toBeVisible();
    await expect(page.getByLabel("Password")).not.toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("A2: protect /list", async ({ page }) => {
    await page.goto("/list");
    await expect(page).toHaveURL(/\/\?callbackUrl=/);
    expect(page.url()).toContain(
      encodeURIComponent("/list"),
    );
  });

  test("A3: protect /factory", async ({ page }) => {
    await page.goto("/factory");
    await expect(page).toHaveURL(/\/\?callbackUrl=/);
    expect(page.url()).toContain(
      encodeURIComponent("/factory"),
    );
  });
});