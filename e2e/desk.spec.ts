import { expect, type Page, test } from "@playwright/test";

/**
 * WP-5.12 phases 1 and 2: the Desk as the planning Layout, one selection, and the Context
 * panel that follows it.
 */

const mod = process.platform === "darwin" ? "Meta" : "Control";
const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;
const ROAD = `${PROJECT}/part one/02 The road.md`;
const ROAD_REL = "part one/02 The road.md";
const ARRIVAL_REL = "part one/01 Arrival.md";

async function mockNotes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries(
      [
        ...(
          window as unknown as { __amlMockNotes: Map<string, { text: string }> }
        ).__amlMockNotes.entries(),
      ].map(([path, note]) => [path, note.text]),
    ),
  );
}

const layout = (page: Page) => page.getByTestId("layout-toggle");
const selectedRefs = (page: Page) =>
  page
    .locator("[data-ref][data-selected]")
    .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute("data-ref")))]);

/**
 * A card's title, which is what a click on a card means: the middle of a Corkboard card is its
 * synopsis field, and clicking into a field is typing, not picking.
 */
const title = (page: Page, rel: string) =>
  page
    .getByTestId(`card-${rel}`)
    .getByRole("button", { name: (rel.split("/").pop() ?? "").replace(/\.md$/, ""), exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
});

/** Enters the Project from the Overview: that lands on the Desk. */
async function enter(page: Page) {
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("desk")).toBeVisible();
}

async function toCorkboard(page: Page) {
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();
}

test("a Project is entered on the Desk, and the Overview's tile is where it starts", async ({
  page,
}) => {
  await enter(page);
  // The lens control stands where the tabs are; the Browser is the Binder, the Context panel
  // is pinned beside it.
  await expect(page.getByTestId("lens-control")).toBeVisible();
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByTestId("binder")).toBeVisible();
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-pinned", "true");
  // The old Project screen is gone: the lenses mount in the Desk.
  await expect(page.getByTestId("project-screen")).toBeVisible();
});

test("the Desk with no Project offers the Projects there are", async ({ page }) => {
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("desk-choose")).toBeVisible();
  await page.getByTestId(`desk-project-${PROJECT}`).click();
  await expect(page.getByTestId("project-screen")).toBeVisible();
});

test("a device left on the old `desk` Layout opens on the Page, with its Browser pinned", async ({
  page,
}) => {
  await page.evaluate(() => {
    localStorage.setItem(
      "aml.layout",
      JSON.stringify({
        state: {
          layout: "desk",
          left: { open: true, pinned: true, width: 300 },
          right: { open: false, pinned: false, width: 320 },
          leftView: "folio",
        },
        version: 2,
      }),
    );
  });
  await page.reload();
  const open = page.getByRole("button", { name: "Open Folio…" });
  if (await open.isVisible().catch(() => false)) await open.click();
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
});

test("⇧⌘L carries a note to its card on the Desk and back, and each Layout keeps its panels", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("project-tab-threads").click();
  await expect(page.getByTestId("threads")).toBeVisible();

  // To the Page: put its Browser away, then open a note there.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
  await page.getByTestId(`binder-${ROAD_REL}`).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("02 The road");
  await page.keyboard.press(`${mod}+Shift+E`);
  await expect(page.getByTestId("panel-left")).toHaveCount(0);

  // The Desk comes back at the lens it was left at, on that note, with its panels as they were.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("threads")).toBeVisible();
  await expect(page.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-pinned", "true");
  expect(await selectedRefs(page)).toEqual([`note:${ROAD}`]);

  // And once more: the selected note is what the Page shows, and its Browser is still away.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByRole("tab", { selected: true })).toContainText("02 The road");
  await expect(page.getByTestId("panel-left")).toHaveCount(0);
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
});

test("one selection is shown in every lens and the Binder, and a change of lens keeps it", async ({
  page,
}) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ROAD_REL).click();

  expect(await selectedRefs(page)).toEqual([`note:${ROAD}`]);
  await expect(page.getByTestId(`binder-${ROAD_REL}`)).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);

  await page.getByTestId("project-tab-threads").click();
  await expect(page.getByTestId("threads")).toBeVisible();
  const card = page.locator(`[data-testid="thread-card"][data-path="${ROAD}"]`).first();
  await expect(card).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId(`binder-${ROAD_REL}`)).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);

  // ⌘2 is the Corkboard on the Desk (the Whiteboard is the first lens), and the card is still
  // the one.
  await page.keyboard.press(`${mod}+2`);
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await expect(page.getByTestId(`card-${ROAD_REL}`)).toHaveAttribute("data-selected", "");

  // Selecting in the Binder selects on the lens.
  await page.getByTestId(`binder-${ARRIVAL_REL}`).click();
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`]);
  await expect(page.getByTestId(`card-${ARRIVAL_REL}`)).toHaveAttribute("data-selected", "");
});

test("selecting opens no tab; ⌘↩ and a double-click open on the Page, and Back returns", async ({
  page,
}) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ARRIVAL_REL).click();
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);
  await title(page, ROAD_REL).click();
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);
  // Still the Desk, and nothing was opened by selecting.
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("corkboard")).toBeVisible();

  // ⌘↩ opens what is selected, and only that.
  await page.keyboard.press(`${mod}+Enter`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByRole("tab", { selected: true })).toContainText("02 The road");

  // Back goes to the Desk, at the Corkboard, with that card selected.
  await page.keyboard.press(`${mod}+[`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("corkboard")).toBeVisible();
  expect(await selectedRefs(page)).toEqual([`note:${ROAD}`]);

  // A double-click opens too, and leaves the earlier tab where it was.
  await title(page, ARRIVAL_REL).dblclick();
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByRole("tab")).toHaveCount(2);
  await expect(page.getByRole("tab", { selected: true })).toContainText("01 Arrival");
});

test("⌘N is still New Note on the Desk, and Escape lets go of the selection", async ({ page }) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ROAD_REL).click();
  expect(await selectedRefs(page)).toHaveLength(1);

  await page.keyboard.press("Escape");
  expect(await selectedRefs(page)).toEqual([]);
  // Escape does not leave the Desk.
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");

  await page.keyboard.press(`${mod}+n`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Untitled");
});

test("arrow keys move the selection and ⇧-arrows extend it", async ({ page }) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ARRIVAL_REL).click();
  await page.keyboard.press("ArrowRight");
  expect(await selectedRefs(page)).toEqual([`note:${ROAD}`]);
  await page.keyboard.press("ArrowLeft");
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`]);
  await page.keyboard.press("Shift+ArrowRight");
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`, `note:${ROAD}`]);
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "several");
  await expect(page.getByTestId("several-body")).toBeVisible();
});

test("with nothing selected the Context panel is the Project: goal, words by part, statuses, threads", async ({
  page,
}) => {
  await enter(page);
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
  await expect(page.getByTestId("project-goal")).toBeVisible();
  await expect(page.getByTestId("project-parts-table")).toBeVisible();
  await expect(page.getByTestId("project-statuses")).toBeVisible();
  // The status bar carries the Project's figures in place of a note's.
  await expect(page.getByTestId("desk-selected")).toBeVisible();

  // The Dashboard is not a screen any more: the Project in the top bar is this same panel.
  await toCorkboard(page);
  await title(page, ROAD_REL).click();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "note");
  await page.getByTestId("project-tab").click();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");
  await expect(page.getByTestId("corkboard")).toBeVisible();
});

test("a Thread, a part and several things each have a body in the Context panel", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("project-tab-threads").click();
  await page.getByTestId("thread-add").click();
  await page.getByTestId("thread-name-input").fill("Romance");
  await page.getByTestId("thread-name-input").press("Enter");
  await expect(page.getByTestId("thread-lane").filter({ hasText: "Romance" })).toBeVisible();

  await page.getByTestId("thread-name").filter({ hasText: "Romance" }).click();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "thread");
  await expect(page.getByTestId("thread-body")).toBeVisible();
  expect(await selectedRefs(page)).toEqual(["thread:Romance"]);

  await page.getByTestId("binder-part one").click();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "part");
  await expect(page.getByTestId("part-body")).toBeVisible();

  await page.getByTestId("project-tab-corkboard").click();
  await title(page, ARRIVAL_REL).click();
  await title(page, ROAD_REL).click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "several");
  await expect(page.getByTestId("several-list")).toBeVisible();
  await page.getByTestId("several-clear").click();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");
});

test("a card edited from the Context panel is written through the editor: one writer, no conflict", async ({
  page,
}) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ROAD_REL).click();
  await expect(page.getByTestId("project-context-synopsis")).toBeVisible();

  await page.getByTestId("project-context-synopsis").fill("They walk east for three days.");
  await page.getByTestId("project-context-synopsis").blur();
  await expect
    .poll(async () => (await mockNotes(page))[ROAD])
    .toContain("synopsis: They walk east for three days.");

  // A second edit straight after the first is not refused as a conflict with the first.
  await page.getByTestId("project-context-status").fill("revised");
  await page.getByTestId("project-context-status").press("Enter");
  await expect.poll(async () => (await mockNotes(page))[ROAD]).toContain("status: revised");
  const text = (await mockNotes(page))[ROAD] ?? "";
  expect(text).toContain("synopsis: They walk east for three days.");
  expect(text).toContain("# The road");
  await expect(page.getByTestId("desk-conflict")).toHaveCount(0);

  // The card shows it, and moving the selection on and back loses nothing.
  await expect(page.getByTestId(`synopsis-${ROAD_REL}`)).toHaveValue(
    "They walk east for three days.",
  );
  await title(page, ARRIVAL_REL).click();
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);
  await title(page, ROAD_REL).click();
  await expect(page.getByTestId("project-context-synopsis")).toHaveValue(
    "They walk east for three days.",
  );
  await expect(page.getByTestId("desk-conflict")).toHaveCount(0);
});

test("a card's own fields and its card menu write the selected Note through the editor too", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("project-tab-threads").click();
  await page.getByTestId("thread-add").click();
  await page.getByTestId("thread-name-input").fill("Romance");
  await page.getByTestId("thread-name-input").press("Enter");
  await toCorkboard(page);

  // Typing in the card's own synopsis selects that card, and the write is the editor's.
  const synopsis = page.getByTestId(`synopsis-${ROAD_REL}`);
  await synopsis.fill("East, for three days.");
  await synopsis.blur();
  await expect
    .poll(async () => (await mockNotes(page))[ROAD])
    .toContain("synopsis: East, for three days.");
  expect(await selectedRefs(page)).toEqual([`note:${ROAD}`]);

  // The card menu's Threads, on the selected card.
  await page.getByTestId(`card-${ROAD_REL}`).getByTestId("corkboard-card-menu").click();
  await page.getByRole("menuitem", { name: "Threads" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Romance" }).click();
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await mockNotes(page))[ROAD]).toMatch(/threads:\s*\n\s+- Romance/);
  const text = (await mockNotes(page))[ROAD] ?? "";
  expect(text).toContain("synopsis: East, for three days.");
  await expect(page.getByTestId("desk-conflict")).toHaveCount(0);

  // The Context panel's chips agree, and a later edit still lands.
  await expect(
    page.getByTestId("project-context-threads").getByRole("button", { name: "Romance" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("project-context-status").fill("final");
  await page.getByTestId("project-context-status").press("Enter");
  await expect.poll(async () => (await mockNotes(page))[ROAD]).toContain("status: final");
  expect((await mockNotes(page))[ROAD]).toMatch(/threads:\s*\n\s+- Romance/);
});

/** Opens the Project's Whiteboards menu and makes one. */
async function newWhiteboard(page: Page, name: string) {
  await page.getByTestId("open-whiteboards").click();
  await page.getByRole("menuitem", { name: "New Whiteboard…" }).click();
  await page.getByTestId("whiteboard-name-field").fill(name);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("whiteboard-panel")).toBeFocused();
  // With nothing on it there is no file, and nothing to come back to.
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.keyboard.type("What if she never leaves?");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Saved");
}

test("a Whiteboard is the Desk's lens: the selection loads behind it, and Escape lets go of it", async ({
  page,
}) => {
  await enter(page);
  await toCorkboard(page);
  await newWhiteboard(page, "Plot");
  // Escape lets go of the idea, and that is all: the Whiteboard is a lens, not a screen.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whiteboard-screen")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whiteboard-screen")).toBeVisible();
  await expect(layout(page)).toHaveText("Desk");

  // Selected and left at once: the Note reaches the editor after the lens has changed, and
  // arriving there is not somebody opening a note.
  await toCorkboard(page);
  await title(page, ARRIVAL_REL).click();
  await page.getByTestId("open-whiteboards").click();
  await page.getByRole("menuitem", { name: "Plot" }).click();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("whiteboard-screen")).toBeVisible();
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);

  // Back on the Corkboard it is the same card that is selected.
  await toCorkboard(page);
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`]);

  // And the Page from the Whiteboard is the Page, with nothing waiting in front of it.
  await page.getByTestId("project-tab-whiteboard").click();
  await page.keyboard.press(`${mod}+Shift+l`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
});

test("on the Desk, too, a card's facts are in one place and its Goals show the book's", async ({
  page,
}) => {
  await enter(page);
  await toCorkboard(page);
  await title(page, ARRIVAL_REL).click();
  const panel = page.getByTestId("note-body");
  await expect(panel.getByTestId("project-context-synopsis")).toBeVisible();
  await panel.getByTestId("context-properties").locator("summary").click();
  await expect(panel.getByTestId("properties-panel")).toBeVisible();
  await expect(panel.getByRole("textbox", { name: "synopsis", exact: true })).toHaveCount(0);
  await expect(panel.getByRole("textbox", { name: "status", exact: true })).toHaveCount(0);
  await panel.getByTestId("context-goals").locator("summary").click();
  await expect(panel.getByTestId("goals-project-count")).toContainText("words in The Salt Road");
});
