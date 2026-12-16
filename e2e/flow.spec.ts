import { expect, type Page, test } from "@playwright/test";
import { clickEndOf, waitForEditor } from "./helpers";

const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;

type Notes = Map<string, { text: string; mtime: number }>;

/** What the mock Folio has on disk — the markdown AML wrote. */
async function notes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const m = (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes;
    return Object.fromEntries([...m.entries()].map(([k, v]) => [k, v.text]));
  });
}

async function openProject(page: Page) {
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
}

/** Opens a document from the Binder, which leaves whatever Project screen was up. */
async function openDocument(page: Page, name: string) {
  // On the Desk a row selects; a double-click is what opens it (WP-5.12).
  await page.getByTestId("binder").getByText(name, { exact: true }).dblclick();
  await waitForEditor(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toContainText("Writing");
});

test("a screen is a place: Back returns to the Corkboard a card was opened from, Forward to the note", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();
  await page
    .getByTestId("card-part one/01 Arrival.md")
    .getByRole("button", { name: "01 Arrival", exact: true })
    .dblclick();
  await waitForEditor(page);
  await expect(page.getByTestId("corkboard")).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+[");
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+]");
  await expect(page.getByTestId("corkboard")).toHaveCount(0);
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Arrival");

  // And once more round, to be sure the way back was not used up.
  await page.keyboard.press("ControlOrMeta+[");
  await expect(page.getByTestId("corkboard")).toBeVisible();

  // Escape lets go of the selection and stays on the Desk (WP-5.12: the Desk is half of the
  // app, not a screen to be dismissed); ⇧⌘L is the way to the Page, and the tab you had.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("project-screen")).toBeVisible();
  await expect(page.locator("[data-ref][data-selected]")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Shift+l");
  await expect(page.getByTestId("project-screen")).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("01 Arrival");
  // The Corkboard's shortcut shows the note's own card, and ⇧⌘L takes the note again.
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await expect(page.getByTestId("card-part one/01 Arrival.md")).toHaveAttribute(
    "data-selected",
    "",
  );
  await page.keyboard.press("ControlOrMeta+Shift+l");
  await expect(page.getByTestId("project-screen")).toHaveCount(0);
});

test("the note knows its Project: its place, its card and its threads are beside the text", async ({
  page,
}) => {
  await page.evaluate((project) => {
    const manifests = (
      window as unknown as { __amlMockManifests: Map<string, { threads: string[] }> }
    ).__amlMockManifests;
    const m = manifests.get(project);
    if (m) m.threads = ["Main plot", "The debt"];
  }, PROJECT);
  await openProject(page);
  await openDocument(page, "01 Arrival");
  await page.getByRole("button", { name: "Context" }).click();

  const section = page.getByTestId("project-context");
  await expect(section.getByTestId("project-context-position")).toHaveText(
    "The Salt Road · part one · 1 of 4",
  );
  await expect(section.getByTestId("project-context-synopsis")).toHaveValue(
    "She reaches the salt flats at dusk.",
  );

  // The card is the note's own front matter, edited through the editor like any property.
  await section.getByTestId("project-context-status").fill("revised");
  await section.getByTestId("project-context-status").press("Enter");
  await section.getByTestId("project-context-threads").getByText("The debt").click();
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 4000 });
  const arrival = (await notes(page))[ARRIVAL] ?? "";
  expect(arrival).toContain("status: revised");
  expect(arrival).toMatch(/threads:\s*\n\s+- The debt/);
  expect(arrival).toContain("She reaches the salt flats at dusk.");

  // Next walks the book in Binder order; a jump shows this document on a screen.
  await section.getByTestId("project-context-next").click();
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("The road");
  await expect(page.getByTestId("project-context-position")).toContainText("2 of 4");
  await page.getByTestId("project-context-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();
});

test("a brainstormed list becomes notes: cards in the Project, in order, and links where the list was", async ({
  page,
}) => {
  await openProject(page);
  await openDocument(page, "02 The road");
  const editor = page.getByTestId("note-editor").locator(".ProseMirror");
  await clickEndOf(page, "p");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- The ferry");
  await page.keyboard.press("Enter");
  await page.keyboard.type("A debt called in");
  await expect(editor.locator("ul li")).toHaveCount(2);

  await page.keyboard.press("ControlOrMeta+K");
  await page.getByTestId("palette-input").fill("Turn List into Notes");
  await page.keyboard.press("Enter");

  // The list is still the page it was, and is now the index of what it produced.
  await expect(editor.locator("ul li a[data-wiki-link]")).toHaveCount(2);
  const all = await notes(page);
  expect(all[`${PROJECT}/part one/The ferry.md`]).toBe("# The ferry\n");
  expect(all[`${PROJECT}/part one/A debt called in.md`]).toBe("# A debt called in\n");

  // In the Binder they follow the note they came from, in the list's order.
  const rows = await page
    .getByTestId("binder-rows")
    .locator('[data-testid^="binder-"]')
    .evaluateAll((els) => els.map((e) => (e.getAttribute("data-testid") ?? "").slice(7)));
  const at = rows.indexOf("part one/02 The road.md");
  expect(rows.slice(at + 1, at + 3)).toEqual([
    "part one/The ferry.md",
    "part one/A debt called in.md",
  ]);

  // Asking again makes nothing twice: an item that is already a link is left alone.
  await page.keyboard.press("ControlOrMeta+K");
  await page.getByTestId("palette-input").fill("Turn List into Notes");
  await page.keyboard.press("Enter");
  await expect(editor.locator("ul li a[data-wiki-link]")).toHaveCount(2);
  expect(Object.keys(await notes(page)).filter((p) => p.includes("The ferry"))).toHaveLength(1);
});

test("a thought is captured from the Overview without leaving it", async ({ page }) => {
  const field = page.getByTestId("capture-input");
  await field.fill("Remember the ferry");
  await field.press("Enter");
  await expect(page.getByTestId("capture-done")).toHaveText("Added to today's note");
  await expect(field).toHaveValue("");
  await field.fill("And the debt");
  await field.press("Enter");
  await expect(page.getByTestId("capture-done")).toHaveText("2 added to today's note");
  await expect(page.getByTestId("overview")).toBeVisible();

  const today = Object.entries(await notes(page)).find(([, text]) =>
    text.includes("- Remember the ferry"),
  );
  expect(today?.[0]).toMatch(/^journal\//);
  expect(today?.[1]).toMatch(/- Remember the ferry\n- And the debt\n$/);

  await page.getByTestId("capture-done").click();
  await expect(page.getByTestId("note-editor")).toContainText("And the debt");
});

test("a View of one Type can gain a note of that Type", async ({ page }) => {
  await page.getByTestId("new-view").click();
  // A new View is waiting for its query, so that is where the caret is.
  await expect(page.getByTestId("view-query")).toBeFocused();
  await page.getByTestId("view-query").fill("type:chapter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-row")).toHaveCount(1);

  await page.getByTestId("view-new-row").click();
  await page.getByTestId("view-new-name").fill("05 Findings");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-row")).toHaveCount(2);
  await expect(page.getByTestId("view-table")).toContainText("05 Findings");
  expect((await notes(page))["05 Findings.md"]).toContain("type: chapter");

  // A View that asks for no one Type has no one thing a new row could be.
  await page.getByTestId("view-query").fill("status:drafting");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-new-row")).toHaveCount(0);
});

test("the Bounding prompt is offered for any note, a Project's included, and stays dismissed", async ({
  page,
}) => {
  await page.getByTestId("folio-tree").getByText("Inbox", { exact: true }).click();
  await expect(page.getByTestId("bounding-prompt")).toBeVisible();
  await page.getByTestId("bounding-prompt").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByTestId("bounding-prompt")).toHaveCount(0);

  // A Bounding is a theme, not a place: a chapter in a Project is offered them like any note.
  await page.getByTestId("folio-tree").getByText("part one").click();
  await page.getByTestId("folio-tree").getByText("01 Arrival").click();
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Arrival");
  await expect(page.getByTestId("bounding-prompt")).toBeVisible();

  // "Not now" used to last until the note was next opened.
  await page.getByRole("tab").filter({ hasText: "Inbox" }).click();
  await expect(page.getByTestId("note-editor")).toContainText("Quick thoughts.");
  await expect(page.getByTestId("bounding-prompt")).toHaveCount(0);
});

test("a new note goes to the Project in front, not beside the note behind it", async ({ page }) => {
  await page.getByTestId("folio-tree").getByText("Inbox", { exact: true }).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("Inbox");

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByTestId("palette-input").fill(`Open Project: ${PROJECT}`);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("project-screen")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+n");
  await expect.poll(async () => Object.keys(await notes(page))).toContain(`${PROJECT}/Untitled.md`);
  expect(Object.keys(await notes(page))).not.toContain("Untitled.md");
});

test("a synopsis half typed in the Context panel does not follow you into another note", async ({
  page,
}) => {
  await openProject(page);
  await openDocument(page, "01 Arrival");
  const panel = page.getByTestId("context-project");
  if (!(await panel.isVisible())) await page.keyboard.press("ControlOrMeta+Shift+i");
  // Two documents whose synopsis is the same, so nothing about the value says the note changed.
  const synopsis = page.getByTestId("project-context-synopsis");
  await synopsis.fill("");
  await synopsis.blur();
  await openDocument(page, "02 The road");
  await synopsis.fill("");
  await synopsis.blur();
  await openDocument(page, "01 Arrival");
  await synopsis.fill("Half a thought");
  // By shortcut, with the caret still in the field.
  await page.keyboard.press("ControlOrMeta+[");
  await expect(page.getByRole("tab", { selected: true })).toContainText("02 The road");
  await expect(synopsis).toHaveValue("");
  await synopsis.focus();
  await synopsis.blur();
  await page.waitForTimeout(1300);
  expect((await notes(page))[`${PROJECT}/part one/02 The road.md`]).not.toContain("Half a thought");
});
