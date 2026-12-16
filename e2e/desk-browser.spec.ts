import { expect, type Page, test } from "@playwright/test";

/**
 * WP-5.12 piece B: the Browser's sections on the Desk, and the Binder with the Folio beneath
 * it on the Page. Boundings, which are not changed by any of it, are checked in both.
 */

const PROJECT = "The Salt Road";
const mod = process.platform === "darwin" ? "Meta" : "Control";
const layout = (page: Page) => page.getByTestId("layout-toggle");
const MARA = `${PROJECT}/bible/character/Mara.md`;

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(layout(page)).toHaveText("Desk");
});

const section = (page: Page, id: string) => page.getByTestId(`browser-section-${id}`);
const toggle = (page: Page, id: string) => page.getByTestId(`browser-section-toggle-${id}`);

test("on the Desk the first tab is four sections, and Boundings and Search are still there", async ({
  page,
}) => {
  for (const id of ["binder", "bible", "whiteboards", "views"]) {
    await expect(section(page, id)).toBeVisible();
  }
  await expect(page.getByTestId("binder")).toBeVisible();
  // The three tabs of the Browser are as they were.
  await expect(page.getByTestId("left-view-folio")).toHaveText("Binder");
  await expect(page.getByTestId("left-view-boundings")).toHaveText("Boundings");
  await expect(page.getByTestId("left-view-search")).toBeVisible();
  // The Binder's row of buttons is gone from the Desk: the sections and the lens control are
  // those ways.
  await expect(page.getByTestId("open-corkboard")).toHaveCount(0);
  await expect(page.getByTestId("open-whiteboards")).toHaveCount(0);
  await expect(page.getByTestId("binder-bible-add")).toHaveCount(0);

  // Boundings are unchanged: the same panel, and back again.
  await page.getByTestId("left-view-boundings").click();
  await expect(page.getByTestId("bounding-academic")).toContainText("Academic");
  await expect(page.getByTestId("desk-browser")).toHaveCount(0);
  await page.getByTestId("left-view-folio").click();
  await expect(page.getByTestId("desk-browser")).toBeVisible();
});

test("a section folds, and is remembered closed on this device", async ({ page }) => {
  await expect(page.getByTestId("binder")).toBeVisible();
  await toggle(page, "binder").click();
  await expect(toggle(page, "binder")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("binder")).toBeHidden();
  await expect(page.getByTestId("browser-section-toggle-views")).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  // Per device: it is in this window's storage, and the Folio never sees it.
  await page.reload();
  const open = page.getByRole("button", { name: "Open Folio…" });
  if (await open.isVisible().catch(() => false)) await open.click();
  const tile = page.getByTestId(`overview-project-${PROJECT}`);
  if (await tile.isVisible().catch(() => false)) await tile.click();
  await expect(toggle(page, "binder")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("binder")).toBeHidden();
  await toggle(page, "binder").click();
  await expect(page.getByTestId("binder")).toBeVisible();
});

test("a Project with no story bible is offered one, and its Notes are rows that select", async ({
  page,
}) => {
  await expect(section(page, "bible")).toContainText("Add a Story Bible");
  await page.getByTestId("bible-add-browser").click();
  // Straight to the Appearances lens, which is where a bible is named.
  await expect(page.getByTestId("appearances")).toBeVisible();
  await expect(page.getByTestId("bible-add-browser")).toHaveCount(0);

  await page.getByTestId("bible-new-character").click();
  await page.getByTestId("bible-new-name").fill("Mara");
  await page.getByTestId("bible-new-name").press("Enter");
  await page.getByTestId("bible-new-name").press("Escape");
  const row = page.getByTestId(`bible-row-${MARA}`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId("bible-group-character")).toContainText("Characters");

  // Selecting is not opening: no tab, and the Context panel is the Note's, with its text.
  await row.click();
  await expect(row).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", MARA);
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText("Mara");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(layout(page)).toHaveText("Desk");

  // And it is the same selection as the lens's.
  await expect(page.locator(`[data-ref="note:${MARA}"][data-selected]`).first()).toBeVisible();

  // A double-click opens it on the Page.
  await row.dblclick();
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Mara");
});

test("the Views of the Folio are rows that open as they always have", async ({ page }) => {
  await page.getByTestId("bible-add-browser").click();
  await expect(page.getByTestId("appearances")).toBeVisible();
  // Adding a story bible makes a View of each Type (WP-5.9).
  const cast = page.getByTestId("view-row-cast");
  await expect(cast).toBeVisible();
  await cast.click();
  await expect(page.getByTestId("view-screen")).toBeVisible();
  await expect(page.getByTestId("view-query")).toHaveValue(
    `type:character path:"${PROJECT}/bible"`,
  );
});

test("a Whiteboard is made from its section and listed there", async ({ page }) => {
  await expect(section(page, "whiteboards")).toContainText("Freeform canvases");
  await page.getByTestId("whiteboard-new").click();
  await page.getByTestId("whiteboard-name-field").fill("Plot");
  await page.getByTestId("whiteboard-name-field").press("Enter");
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Plot");
});

test("the find field narrows every section to what is named so", async ({ page }) => {
  await expect(page.getByTestId("binder-part one/02 The road.md")).toBeVisible();
  await page.getByTestId("browser-find").fill("salt");
  await expect(page.getByTestId("binder-part two/03 Salt.md")).toBeVisible();
  await expect(page.getByTestId("binder-part one/02 The road.md")).toHaveCount(0);
  // Escape in the field clears it, and does not clear the Desk's selection.
  await page.getByTestId("browser-find").press("Escape");
  await expect(page.getByTestId("browser-find")).toHaveValue("");
  await expect(page.getByTestId("binder-part one/02 The road.md")).toBeVisible();
});

test("on the Page the Binder has the whole Folio beneath it: a note outside the Project opens in place", async ({
  page,
}) => {
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByTestId("page-browser")).toBeVisible();
  await expect(page.getByTestId("binder")).toBeVisible();
  await expect(page.getByTestId("folio-tree")).toBeVisible();
  await expect(page.getByTestId("left-view-boundings")).toBeVisible();

  // Inbox is not in the book, and is one click away without leaving it.
  await page.getByTestId("folio-tree").getByText("Inbox", { exact: true }).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("Inbox");
  await expect(page.getByTestId("binder")).toBeVisible();
  await expect(page.getByTestId("binder-title")).toContainText(PROJECT);

  // Both fold, each on its own.
  await toggle(page, "folio").click();
  await expect(page.getByTestId("folio-tree")).toBeHidden();
  await expect(page.getByTestId("binder")).toBeVisible();
  await toggle(page, "binder").click();
  await expect(page.getByTestId("binder")).toBeHidden();

  // Boundings, one click away here too.
  await page.getByTestId("left-view-boundings").click();
  await expect(page.getByTestId("bounding-academic")).toContainText("Academic");
});

test("a new note outside the book is named in the Folio tree, not in the Binder", async ({
  page,
}) => {
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await page.getByTestId("folio-tree").getByText("Inbox", { exact: true }).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("Inbox");
  await page.keyboard.press(`${mod}+n`);
  await expect(page.getByRole("tab", { selected: true })).toContainText("Untitled");
  await expect(page.getByTestId("rename-field")).toHaveCount(1);
  await expect(page.getByTestId("binder-rename")).toHaveCount(0);
});
