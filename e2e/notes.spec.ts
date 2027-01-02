import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const e2eAuthSecret =
  process.env.E2E_AUTH_SECRET ?? "playwright-e2e-auth-secret-local";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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
  await expect(page.getByTestId("note-save-status")).toHaveText("Saved", {
    timeout: 10_000,
  });
}

async function waitForEditorIdle(page: import("@playwright/test").Page) {
  await editorSurface(page);
  await expect(page.getByTestId("note-save-status")).not.toHaveText("Saving...", {
    timeout: 10_000,
  });
}

const SAVE_POST_DELAY_MS = 1200;

function isSaveActionPayload(payload: string) {
  return payload.includes("clientRevision") && payload.includes("baseRevision");
}

async function delaySavePosts(page: import("@playwright/test").Page) {
  let delayedInFlight = 0;
  await page.route("**/list", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const payload = request.postData() ?? "";
      if (isSaveActionPayload(payload)) {
        delayedInFlight += 1;
        await new Promise((resolve) => setTimeout(resolve, SAVE_POST_DELAY_MS));
        delayedInFlight -= 1;
      }
    }
    await route.continue();
  });
  return {
    isDelayedSavePending: () => delayedInFlight > 0,
  };
}

async function assertSaveStillInFlight(
  page: import("@playwright/test").Page,
  delay: { isDelayedSavePending: () => boolean },
) {
  const status = await page.getByTestId("note-save-status").textContent();
  expect(status === "Saving..." || delay.isDelayedSavePending()).toBeTruthy();
}

async function editorPlainText(page: import("@playwright/test").Page) {
  return (await editorSurface(page)).innerText();
}

async function caretIsAtEnd(page: import("@playwright/test").Page) {
  return page.locator('[data-testid="note-editor"] .bn-editor').evaluate((node) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      return false;
    }
    const range = selection.getRangeAt(0);
    if (!node.contains(range.endContainer) && range.endContainer !== node) {
      return false;
    }
    const after = document.createRange();
    after.selectNodeContents(node);
    after.setStart(range.endContainer, range.endOffset);
    return after.toString().replace(/\u200b/g, "").trim() === "";
  });
}

async function setDocumentVisibility(
  page: import("@playwright/test").Page,
  state: "hidden" | "visible",
) {
  await page.evaluate((visibilityState) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibilityState,
    });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => visibilityState === "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

function addNoteButton(page: import("@playwright/test").Page) {
  return page.getByRole("button", { name: "Add note" });
}

function addFolderButton(page: import("@playwright/test").Page) {
  return page.getByRole("button", { name: "Add folder" });
}

function treeNote(page: import("@playwright/test").Page, name: string) {
  return page.getByTestId("tree-note").filter({
    hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
  });
}

function treeFolder(page: import("@playwright/test").Page, name: string) {
  return page.getByTestId("tree-folder").filter({
    hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
  });
}

async function editorSurface(page: import("@playwright/test").Page) {
  const editor = page.locator('[data-testid="note-editor"] .bn-editor');
  await expect(editor).toBeVisible({ timeout: 15_000 });
  return editor;
}

async function waitForSelectedNote(
  page: import("@playwright/test").Page,
  name: string | RegExp,
) {
  await expect(
    page.locator('[data-testid="tree-note"][aria-current="true"]'),
  ).toHaveText(name, { timeout: 10_000 });
  return editorSurface(page);
}

async function renameNote(
  page: import("@playwright/test").Page,
  currentName: string,
  nextName: string,
) {
  const row = treeNote(page, currentName).locator(
    "xpath=ancestor::div[@data-tree-kind='note']",
  );
  await row.hover();
  await row.getByRole("button", { name: "Rename note" }).click();
  const renameInput = page.getByRole("textbox", { name: "Rename note" });
  await expect(renameInput).toBeVisible({ timeout: 10_000 });
  await renameInput.fill(nextName);
  await renameInput.press("Enter");
  await expect(treeNote(page, nextName)).toBeVisible({ timeout: 10_000 });
}

async function renameFolder(
  page: import("@playwright/test").Page,
  currentName: string,
  nextName: string,
) {
  await treeFolder(page, currentName).hover();
  await page.getByRole("button", { name: "Rename folder" }).click({ force: true });
  const renameInput = page.getByRole("textbox", { name: "Rename folder" });
  await expect(renameInput).toBeVisible({ timeout: 10_000 });
  await renameInput.fill(nextName);
  await renameInput.press("Enter");
  await expect(treeFolder(page, nextName)).toBeVisible({ timeout: 10_000 });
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
  await expect(treeNote(page, "untitled")).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("My first note"),
  ).toBeVisible();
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
  await renameNote(page, "untitled", "Persist me");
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
  const editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("# Older note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("first");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Older note");

  await addNoteButton(page).click();
  const editor2 = await waitForSelectedNote(page, /^untitled$/);
  await editor2.click();
  await page.keyboard.type("# Newer note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Newer note");
  await treeNote(page, "Newer note").click();
  const newerEditor = await editorSurface(page);
  await newerEditor.click();
  await page.keyboard.type("!");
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
  await expect(treeNote(page, "untitled")).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Body without title"),
  ).toBeVisible();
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
  await renameNote(page, "untitled", "Remove me");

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
  await editorSurface(page);
  await renameNote(page, "untitled", "Keep me");

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(treeNote(page, "Keep me")).toBeVisible();
});

test("T8: multi-select", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  let editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("# Note A");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Content A");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note A");

  await addNoteButton(page).click();
  editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("# Note B");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Content B");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note B");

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
  await expect(treeNote(page, "untitled")).toBeVisible();
  await expect(
    page.locator("aside").getByText("## Sidebar title"),
  ).not.toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Sidebar title"),
  ).toBeVisible();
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
  let editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("# First note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keep this content");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "First note");

  await addNoteButton(page).click();
  editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("# Second note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Other content");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Second note");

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
  await expect(page.getByRole("heading", { name: "Task board" })).toBeVisible({
    timeout: 15_000,
  });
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

test("R1: tree load shows server folders and notes", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await expect(treeFolder(page, "untitled")).toBeVisible();
  await addNoteButton(page).click();
  await expect(treeNote(page, "untitled 1")).toBeVisible();
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeFolder(page, "untitled")).toBeVisible();
  await expect(treeNote(page, "untitled 1")).toBeVisible();
});

test("R2: create folder untitled twice at root", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await addFolderButton(page).click();
  await expect(treeFolder(page, "untitled")).toBeVisible();
  await expect(treeFolder(page, "untitled 1")).toBeVisible();
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeFolder(page, "untitled")).toBeVisible();
  await expect(treeFolder(page, "untitled 1")).toBeVisible();
});

test("R3: create notes inside a selected folder", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await treeFolder(page, "untitled").click();
  await addNoteButton(page).click();
  await waitForSelectedNote(page, /^untitled$/);
  await treeFolder(page, "untitled").click();
  await addNoteButton(page).click();
  await waitForSelectedNote(page, /^untitled 1$/);
});

test("R4: rename note persists after reload", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await editorSurface(page);
  await renameNote(page, "untitled", "Weekly plan");
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeNote(page, "Weekly plan")).toBeVisible();
});

test("R5: rename folder persists and keeps children nested", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await treeFolder(page, "untitled").click();
  await addNoteButton(page).click();
  await expect(treeNote(page, "untitled")).toBeVisible();
  await waitForSelectedNote(page, /^untitled$/);
  await renameFolder(page, "untitled", "Projects");
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeFolder(page, "Projects")).toBeVisible();
  await expect(treeNote(page, "untitled")).toBeVisible();
});

test("R6: select note, save body, reload keeps content and title", async ({
  page,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Saved body text");
  await waitForAutosave(page);
  await treeNote(page, "untitled").click();
  await page.reload();
  await waitForNotesReady(page);
  await expect(treeNote(page, "untitled")).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Saved body text"),
  ).toBeVisible();
});

test("R7: rapid switch shows the newly selected note", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  let editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("Alpha body");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note A");

  await addNoteButton(page).click();
  editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("Beta body");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note B");

  await treeNote(page, "Note A").click();
  editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type(" more");
  await treeNote(page, "Note B").click();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Beta body"),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Alpha body"),
  ).not.toBeVisible();
});

test("R8: delete folder cascades notes after reload", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addFolderButton(page).click();
  await treeFolder(page, "untitled").click();
  await addNoteButton(page).click();
  await expect(treeNote(page, "untitled")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete folder" }).click();
  await expect(treeFolder(page, "untitled")).not.toBeVisible();
  await page.reload();
  await waitForNotesReady(page);
  await expect(page.getByText("No folders or notes yet")).toBeVisible();
});

test("R9: failed rename rolls back and shows a banner", async ({
  page,
  request,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  await expect(treeNote(page, "untitled")).toBeVisible();
  const armed = await request.post("/api/test/notes/fail-next-mutation", {
    headers: { "x-e2e-auth-secret": e2eAuthSecret },
    data: { secret: e2eAuthSecret },
  });
  expect(armed.ok()).toBeTruthy();
  await page.getByRole("button", { name: "Rename note" }).click();
  const renameInput = page.getByRole("textbox", { name: "Rename note" });
  await renameInput.fill("Should roll back");
  await renameInput.press("Enter");
  await expect(page.getByText("Could not update the tree.")).toBeVisible();
  await expect(treeNote(page, "untitled")).toBeVisible();
  await expect(treeNote(page, "Should roll back")).not.toBeVisible();
});

test("R10: unauthenticated image upload is rejected", async ({
  playwright,
}) => {
  const guest = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3000",
    storageState: { cookies: [], origins: [] },
  });
  const response = await guest.post("/api/notes/images", {
    multipart: {
      noteId: "missing",
      file: {
        name: "tiny.png",
        mimeType: "image/png",
        buffer: TINY_PNG,
      },
    },
  });
  expect(response.status()).toBe(401);
  await guest.dispose();
});

test("R11: authenticated image upload still works", async ({
  page,
  request,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await editorSurface(page);
  const noteId = await page
    .locator("[data-tree-kind='note']")
    .first()
    .getAttribute("data-tree-id");
  expect(noteId).toBeTruthy();
  const upload = await request.post("/api/notes/images", {
    multipart: {
      noteId: noteId ?? "",
      file: {
        name: "tiny.png",
        mimeType: "image/png",
        buffer: TINY_PNG,
      },
    },
  });
  expect(upload.ok()).toBeTruthy();
  const payload = (await upload.json()) as { url?: string };
  expect(payload.url).toMatch(/^\/api\/notes\/images\//);
  const image = await request.get(payload.url ?? "");
  expect(image.ok()).toBeTruthy();
});

test("R12: factory board remains reachable", async ({ page }) => {
  await page.goto("/factory");
  await expect(page.getByRole("heading", { name: "Task board" })).toBeVisible();
});

test("T44-type: rapid rich typing keeps every line", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("# T44 heading", { delay: 0 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("Emoji paragraph 📝", { delay: 0 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("```", { delay: 0 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("unique-code-body-t44", { delay: 0 });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("following paragraph t44", { delay: 0 });

  const surface = page.locator('[data-testid="note-editor"]');
  await expect(surface.getByText("T44 heading")).toBeVisible();
  await expect(surface.getByText("Emoji paragraph 📝")).toBeVisible();
  await expect(surface.getByText("unique-code-body-t44")).toBeVisible();
  await expect(surface.getByText("following paragraph t44")).toBeVisible();

  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("T44 heading"),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Emoji paragraph 📝"),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-testid="note-editor"]')
      .getByText("unique-code-body-t44"),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-testid="note-editor"]')
      .getByText("following paragraph t44"),
  ).toBeVisible();
});

test("T44-net: typing does not save on every keystroke", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  await waitForAutosave(page);

  let savePosts = 0;
  let otherActionPosts = 0;
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().includes("/list")) {
      return;
    }
    const payload = request.postData() ?? "";
    if (payload.includes("clientRevision") && payload.includes("baseRevision")) {
      savePosts += 1;
      return;
    }
    if (request.headers()["next-action"]) {
      otherActionPosts += 1;
    }
  });

  const editor = await editorSurface(page);
  await editor.click();
  const typed = "abcdefghijklmnopqrstuvwxyz0123456789 extra";
  await page.keyboard.type(typed, { delay: 20 });
  expect(savePosts).toBe(0);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(typed),
  ).toBeVisible();
  await waitForAutosave(page);
  expect(savePosts).toBeGreaterThanOrEqual(1);
  expect(otherActionPosts).toBe(0);
});

test("T44-switch: note A edits do not leak into note B", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  let editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("Alpha unique body");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note A");

  await addNoteButton(page).click();
  editor = await waitForSelectedNote(page, /^untitled$/);
  await editor.click();
  await page.keyboard.type("Beta unique body");
  await waitForAutosave(page);
  await renameNote(page, "untitled", "Note B");

  await treeNote(page, "Note A").click();
  editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type(" unsaved-from-A");
  await treeNote(page, "Note B").click();
  await waitForSelectedNote(page, "Note B");
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Beta unique body"),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("unsaved-from-A"),
  ).not.toBeVisible();
  await waitForAutosave(page);

  await treeNote(page, "Note A").click();
  await waitForSelectedNote(page, "Note A");
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("unsaved-from-A"),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Beta unique body"),
  ).not.toBeVisible();
});

test("T44-rename: sidebar rename does not reset the editor", async ({
  page,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Body stays after rename");
  await renameNote(page, "untitled", "Renamed during edit");
  await editor.click();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Body stays after rename"),
  ).toBeVisible();
  await expect(page.locator('[data-testid="note-editor"]')).toBeVisible();
});

test("T44-fail: failed save keeps local text and retries", async ({
  page,
  request,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  await waitForAutosave(page);
  const armed = await request.post("/api/test/notes/fail-next-save", {
    headers: { "x-e2e-auth-secret": e2eAuthSecret },
    data: { secret: e2eAuthSecret },
  });
  expect(armed.ok()).toBeTruthy();

  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Keep this after failed save");
  await expect(page.getByTestId("note-save-status")).toHaveText(
    "Could not save note.",
    { timeout: 10_000 },
  );
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Keep this after failed save"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(
    page
      .locator('[data-testid="note-editor"]')
      .getByText("Keep this after failed save"),
  ).toBeVisible();
});

test("T44-remount: autosave does not remount BlockNote", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.evaluate((node) => {
    node.setAttribute("data-t44-mount", "alive");
  });
  await editor.click();
  await page.keyboard.type("Remount check text");
  await waitForAutosave(page);
  await expect(page.locator('[data-testid="note-editor"] .bn-editor')).toHaveAttribute(
    "data-t44-mount",
    "alive",
  );
});

test("T44-blur: blur flushes without waiting another debounce cycle", async ({
  page,
}) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.click();
  await page.keyboard.type("Blur flush body");
  await page.getByText("Workspace").click();
  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText("Blur flush body"),
  ).toBeVisible();
});

test("T44-unload: dirty reload warns or keeps typed text", async ({ page }) => {
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.click();
  const unique = `unload-${Date.now()}`;
  await page.keyboard.type(unique);

  let sawDialog = false;
  page.once("dialog", async (dialog) => {
    sawDialog = true;
    await dialog.accept();
  });
  await page.reload();
  await waitForNotesReady(page);
  const persisted = await page
    .locator('[data-testid="note-editor"]')
    .getByText(unique)
    .isVisible()
    .catch(() => false);
  expect(sawDialog || persisted).toBeTruthy();
});

test("T49-overlap: typing during in-flight save keeps text, caret, and mount", async ({
  page,
}) => {
  const delay = await delaySavePosts(page);
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.evaluate((node) => {
    node.setAttribute("data-t49-mount", "alive");
  });
  await editor.click();

  const first = `t49-overlap-first-${Date.now()}`;
  const suffix = ` t49-overlap-suffix-${Date.now()}`;
  await page.keyboard.type(first, { delay: 0 });
  await expect(page.getByTestId("note-save-status")).toHaveText("Saving...", {
    timeout: 10_000,
  });
  await assertSaveStillInFlight(page, delay);

  let typed = first;
  let previousLength = (await editorPlainText(page)).length;
  for (const character of suffix) {
    await page.keyboard.type(character, { delay: 0 });
    typed += character;
    const text = await editorPlainText(page);
    expect(text.length).toBeGreaterThanOrEqual(previousLength);
    expect(text.includes(first)).toBeTruthy();
    expect(text.includes(typed.trim()) || text.replace(/\s+/g, " ").includes(typed.trim())).toBeTruthy();
    previousLength = text.length;
  }

  await expect(editor).toHaveAttribute("data-t49-mount", "alive");
  await expect(editor).toBeFocused();
  expect(await caretIsAtEnd(page)).toBeTruthy();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(first),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(suffix.trim()),
  ).toBeVisible();
  await waitForAutosave(page);
  await expect(editor).toHaveAttribute("data-t49-mount", "alive");
});

test("T49-net: overlap typing does not save once per character", async ({
  page,
}) => {
  const delay = await delaySavePosts(page);
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  await waitForAutosave(page);

  let savePosts = 0;
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().includes("/list")) {
      return;
    }
    if (isSaveActionPayload(request.postData() ?? "")) {
      savePosts += 1;
    }
  });

  const editor = await editorSurface(page);
  await editor.click();
  const first = `t49-net-first-${Date.now()}`;
  const suffix = `t49netsuf${Date.now()}`;
  await page.keyboard.type(first, { delay: 0 });
  await expect(page.getByTestId("note-save-status")).toHaveText("Saving...", {
    timeout: 10_000,
  });
  await assertSaveStillInFlight(page, delay);
  expect(savePosts).toBe(1);

  const started = Date.now();
  await page.keyboard.type(suffix, { delay: 0 });
  expect(Date.now() - started).toBeLessThan(650);
  expect(savePosts).toBe(1);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(first),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(suffix),
  ).toBeVisible();

  await waitForAutosave(page);
  expect(savePosts).toBeLessThanOrEqual(2);
  await page.reload();
  await waitForNotesReady(page);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(first),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(suffix),
  ).toBeVisible();
});

test("T49-delay: slow save does not clobber newer typing", async ({ page }) => {
  const delay = await delaySavePosts(page);
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.evaluate((node) => {
    node.setAttribute("data-t49-mount", "alive");
  });
  await editor.click();

  const first = `t49-delay-first-${Date.now()}`;
  const suffix = ` t49-delay-suffix-${Date.now()}`;
  await page.keyboard.type(first, { delay: 0 });
  await expect(page.getByTestId("note-save-status")).toHaveText("Saving...", {
    timeout: 10_000,
  });
  await assertSaveStillInFlight(page, delay);
  await page.keyboard.type(suffix, { delay: 0 });

  await expect
    .poll(
      async () => {
        const text = await editorPlainText(page);
        const mounted = await editor.getAttribute("data-t49-mount");
        const status = await page.getByTestId("note-save-status").textContent();
        return (
          text.includes(first) &&
          text.includes(suffix.trim()) &&
          mounted === "alive" &&
          status === "Saved"
        );
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();

  await expect(editor).toHaveAttribute("data-t49-mount", "alive");
  expect(await caretIsAtEnd(page)).toBeTruthy();
  await expect(editor).toBeFocused();
  const finalText = await editorPlainText(page);
  expect(finalText.includes(first)).toBeTruthy();
  expect(finalText.includes(suffix.trim())).toBeTruthy();
});

test("T49-hide: hiding the tab during in-flight save flushes latest edits", async ({
  page,
}) => {
  const delay = await delaySavePosts(page);
  await page.goto("/list");
  await waitForNotesReady(page);
  await addNoteButton(page).click();
  await waitForEditorIdle(page);
  const editor = await editorSurface(page);
  await editor.click();

  const first = `t49-hide-first-${Date.now()}`;
  const suffix = ` t49-hide-suffix-${Date.now()}`;
  await page.keyboard.type(first, { delay: 0 });
  await expect(page.getByTestId("note-save-status")).toHaveText("Saving...", {
    timeout: 10_000,
  });
  await assertSaveStillInFlight(page, delay);
  await page.keyboard.type(suffix, { delay: 0 });
  await assertSaveStillInFlight(page, delay);

  await setDocumentVisibility(page, "hidden");
  await setDocumentVisibility(page, "visible");
  await waitForAutosave(page);
  await page.reload();
  await waitForNotesReady(page);
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(first),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="note-editor"]').getByText(suffix.trim()),
  ).toBeVisible();
});
