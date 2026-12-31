import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const e2eAuthSecret =
  process.env.E2E_AUTH_SECRET ?? "playwright-e2e-auth-secret-local";

async function resetNotesDb(request: import("@playwright/test").APIRequestContext) {
  await request.post("/api/test/notes/reset", {
    headers: { "x-e2e-auth-secret": e2eAuthSecret },
    data: { secret: e2eAuthSecret },
  });
}

async function waitForNotesReady(page: import("@playwright/test").Page) {
  await expect(page.getByText("Loading notes…")).not.toBeVisible({
    timeout: 15_000,
  });
}

async function waitForAutosave(page: import("@playwright/test").Page) {
  await page.waitForTimeout(950);
}

function addNoteButton(page: import("@playwright/test").Page) {
  return page.getByRole("button", { name: "Add note" });
}

function addFolderButton(page: import("@playwright/test").Page) {
  return page.getByRole("button", { name: "Add folder" });
}

function treeNote(page: import("@playwright/test").Page, name: string) {
  return page.getByTestId("tree-note").filter({ hasText: name });
}

async function editorSurface(page: import("@playwright/test").Page) {
  const editor = page.locator('[data-testid="note-editor"] .bn-editor');
  await expect(editor).toBeVisible({ timeout: 15_000 });
  return editor;
}

test.beforeEach(async ({ request }) => {
  await resetNotesDb(request);
});

test("T1: initial empty load", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await expect(page.getByTestId("notes-sidebar")).toBeVisible();
  await expect(addNoteButton(page)).toBeVisible();
  await expect(addFolderButton(page)).toBeVisible();
  await expect(page.getByText("No folders or notes yet")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /edit the/i }),
  ).not.toBeVisible();
  await expect(page.locator('[data-testid="note-editor"]')).not.toBeVisible();
});

test("T2: create note", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# My first note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Body text for preview");
  await waitForAutosave(page);
  await expect(treeNote(page, "My first note")).toBeVisible();
});

test("T3: persistence", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Persist me");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Still here after reload");
  await waitForAutosave(page);
  await expect(treeNote(page, "Persist me")).toBeVisible();
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeNote(page, "Persist me")).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Still here after reload"),
  ).toBeVisible();
});

test("T4: second note ordering", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Older note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("first");
  await waitForAutosave(page);

  await addNoteButton(page).click();
  const editor2 = await editorSurface(page);
  await editor2.click();
  await page.keyboard.type("# Newer note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second");
  await waitForAutosave(page);

  const listItems = page.getByTestId("tree-note");
  await expect(listItems.nth(0)).toContainText("Newer note");
  await expect(listItems.nth(1)).toContainText("Older note");
});

test("T5: untitled fallback", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Body without title");
  await waitForAutosave(page);
  await expect(treeNote(page, "Body without title")).toBeVisible();
});

test("T6: delete confirm", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Remove me");
  await page.keyboard.press("Enter");
  await page.keyboard.type("bye");
  await waitForAutosave(page);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(treeNote(page, "Remove me")).not.toBeVisible();
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeNote(page, "Remove me")).not.toBeVisible();
});

test("T7: delete cancel", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Keep me");
  await waitForAutosave(page);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(treeNote(page, "Keep me")).toBeVisible();
});

test("T8: multi-select", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  let editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Note A");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Content A");
  await waitForAutosave(page);

  await addNoteButton(page).click();
  editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Note B");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Content B");
  await waitForAutosave(page);

  await treeNote(page, "Note A").click();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Content A"),
  ).toBeVisible();

  await treeNote(page, "Note B").click();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Content B"),
  ).toBeVisible();
});

test("T9: rich block", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Quote note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("> A quoted line");
  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(page.locator('[data-testid="note-editor"]').getByText("A quoted line")).toBeVisible();
});

test("T26-dark: BlockNote editor follows dark color scheme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Dark theme text");
  const backgroundColor = await editor.evaluate((el) =>
    getComputedStyle(el).backgroundColor,
  );
  expect(backgroundColor).not.toBe("rgb(255, 255, 255)");
});

test("T26-drag-menu: drag handle shows colors and delete", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Block for side menu");
  const paragraph = page
    .locator('[data-testid="note-editor"] [data-content-type="paragraph"]')
    .first();
  await paragraph.hover();
  const dragHandle = page.getByRole("button", { name: "Open block menu" });
  await expect(dragHandle).toBeVisible({ timeout: 10_000 });
  await dragHandle.click();
  const menu = page.locator(".bn-drag-handle-menu").first();
  await expect(menu).toBeVisible({ timeout: 10_000 });
  await expect(menu.getByText(/delete/i)).toBeVisible();
  await expect(menu.getByText(/color/i)).toBeVisible();
});

test("T26-sidebar-heading: list title strips ## prefix", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("## Sidebar title");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Body under heading");
  await waitForAutosave(page);
  await expect(treeNote(page, "Sidebar title")).toBeVisible();
  await expect(
    page.locator("aside").getByText("## Sidebar title"),
  ).not.toBeVisible();
});

test("T11: migration", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("notes-migration-done-v1");
    localStorage.removeItem("notes-migration-prompt-v1");
  });
  await page.goto("/list");
  await waitForNotesReady(page);
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("MyNotesDexie", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("notes")) {
          db.createObjectStore("notes", { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("notes", "readwrite");
        tx.objectStore("notes").put({
          id: crypto.randomUUID(),
          title: "Local only",
          content: "From IndexedDB",
          updatedAt: new Date().toISOString(),
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  });
  await page.reload();
  await waitForNotesReady(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Import" }).click();
  await expect(treeNote(page, "Local only")).toBeVisible({
    timeout: 15_000,
  });
});

test("T18a: add folder default untitled names", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await expect(page.getByTestId("tree-folder").filter({ hasText: /^untitled$/ })).toBeVisible();
  await addFolderButton(page).click();
  await expect(
    page.getByTestId("tree-folder").filter({ hasText: "untitled 1" }),
  ).toBeVisible();
});

test("T18b: sibling collision across folder and note", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  const folder = page.getByTestId("tree-folder").first();
  await expect(folder).toBeVisible();
  await page.getByRole("button", { name: "Rename folder" }).click();
  const renameInput = page.getByRole("textbox", { name: "Rename folder" });
  await renameInput.fill("Untitled");
  await renameInput.press("Enter");
  await expect(
    page.getByTestId("tree-folder").filter({ hasText: "Untitled" }),
  ).toBeVisible({ timeout: 10_000 });
  await addNoteButton(page).click();
  await expect(treeNote(page, "untitled 1")).toBeVisible({ timeout: 10_000 });
});

test("T18c: inline rename commits on Enter", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await editorSurface(page);
  await expect(
    page.getByTestId("tree-note").filter({ hasText: /^untitled$/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Rename note" }).click();
  const renameInput = page.getByRole("textbox", { name: "Rename note" });
  await renameInput.fill("Renamed note");
  await renameInput.press("Enter");
  await expect(treeNote(page, "Renamed note")).toBeVisible({ timeout: 10_000 });
  await treeNote(page, "Renamed note").click();
  await expect(page.locator('[data-testid="note-editor"]')).toBeVisible();
});

test("T18d: edit icon does not select the note", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  let editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# First note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keep this content");
  await waitForAutosave(page);

  await addNoteButton(page).click();
  editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# Second note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Other content");
  await waitForAutosave(page);

  await treeNote(page, "First note").click();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Keep this content"),
  ).toBeVisible();

  const secondRow = page
    .getByTestId("tree-note")
    .filter({ hasText: "Second note" })
    .locator("xpath=ancestor::div[@data-tree-kind='note']");
  await secondRow.getByRole("button", { name: "Rename note" }).click();
  await expect(page.getByRole("textbox", { name: "Rename note" })).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Keep this content"),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Other content"),
  ).not.toBeVisible();
});

test("T18e: factory link from workspace header", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await page.getByRole("link", { name: "Factory" }).click();
  await expect(page).toHaveURL(/\/factory$/);
  await expect(page.getByRole("heading", { name: "Task board" })).toBeVisible();
});

test("T18f: mobile drawer can add a note", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/list");
  await waitForNotesReady(page);
  await expect(page.getByTestId("notes-sidebar")).not.toBeVisible();
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await expect(page.getByTestId("notes-sidebar")).toBeVisible();
  await addNoteButton(page).click();
  await expect(page.locator('[data-testid="note-editor"]')).toBeVisible({
    timeout: 15_000,
  });
});
