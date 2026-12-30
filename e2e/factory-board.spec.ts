import { expect, test } from "@playwright/test";

test("home page still renders", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "New Note" }),
  ).toBeVisible();
});

test("factory board loads", async ({ page }) => {
  await page.goto("/factory");
  await expect(page.getByRole("heading", { name: "Task board" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Take" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "In Progress" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "QA" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ready to deploy" })).toBeVisible();
});

test("factory board shows pull request pipeline status", async ({ page }) => {
  await page.goto("/factory");
  const lint = page.getByText("Lint", { exact: true });
  if ((await lint.count()) === 0) {
    test.skip(true, "No factory pull request is on the board");
  }
  await expect(lint.first()).toBeVisible();
  await expect(page.getByText("Unit tests", { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText(/^(running|passed|failed)$/).first(),
  ).toBeVisible();
});
