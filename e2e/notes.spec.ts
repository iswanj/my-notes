import { expect, test } from "@playwright/test";

async function waitForNotesReady(page: import("@playwright/test").Page) {
  await expect(page.getByText("Loading notes…")).not.toBeVisible({
    timeout: 10_000,
  });
}

async function waitForAutosave(page: import("@playwright/test").Page) {
  await page.waitForTimeout(600);
}

function newNoteButton(page: import("@playwright/test").Page) {
  return page.getByRole("banner").getByRole("button", { name: "New Note" });
}

test("T1: initial empty load", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await expect(newNoteButton(page)).toBeVisible();
  await expect(page.getByText("No notes yet")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /edit the/i }),
  ).not.toBeVisible();
});

test("T2: create note", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await expect(page.locator("#note-title")).toBeFocused();
  await page.locator("#note-title").fill("My first note");
  await page.locator("#note-body").fill("Body text for preview");
  await expect(page.getByRole("button", { name: "My first note" })).toBeVisible();
  await expect(
    page.locator("aside").getByText("Body text for preview"),
  ).toBeVisible();
});

test("T3: persistence", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-title").fill("Persist me");
  await page.locator("#note-body").fill("Still here after reload");
  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(page.getByRole("button", { name: "Persist me" })).toBeVisible();
  await expect(page.locator("#note-title")).toHaveValue("Persist me");
  await expect(page.locator("#note-body")).toHaveValue("Still here after reload");
});

test("T4: second note ordering", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-title").fill("Older note");
  await page.locator("#note-body").fill("first");
  await waitForAutosave(page);

  await newNoteButton(page).click();
  await expect(page.locator("#note-title")).toHaveValue("");
  await page.locator("#note-title").fill("Newer note");
  await page.locator("#note-body").fill("second");
  await waitForAutosave(page);

  const listItems = page.locator("aside ul li button");
  await expect(listItems.nth(0)).toContainText("Newer note");
  await expect(listItems.nth(1)).toContainText("Older note");
});

test("T5: untitled fallback", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-body").fill("Body without title");
  await waitForAutosave(page);
  await expect(page.getByRole("button", { name: "Untitled" })).toBeVisible();
});

test("T6: delete confirm", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-title").fill("Remove me");
  await page.locator("#note-body").fill("bye");
  await waitForAutosave(page);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByRole("button", { name: "Remove me" })).not.toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove me" })).not.toBeVisible();
});

test("T7: delete cancel", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-title").fill("Keep me");
  await waitForAutosave(page);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Keep me" })).toBeVisible();
});

test("T8: multi-select", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await newNoteButton(page).click();
  await page.locator("#note-title").fill("Note A");
  await page.locator("#note-body").fill("Content A");
  await waitForAutosave(page);

  await newNoteButton(page).click();
  await expect(page.locator("#note-title")).toHaveValue("");
  await page.locator("#note-title").fill("Note B");
  await page.locator("#note-body").fill("Content B");
  await waitForAutosave(page);

  await page.getByRole("button", { name: "Note A" }).click();
  await expect(page.locator("#note-title")).toHaveValue("Note A");
  await expect(page.locator("#note-body")).toHaveValue("Content A");

  await page.getByRole("button", { name: "Note B" }).click();
  await expect(page.locator("#note-title")).toHaveValue("Note B");
  await expect(page.locator("#note-body")).toHaveValue("Content B");
});