import { expect, type Locator, type Page, test } from "@playwright/test";
import { LINE_START, waitForEditor } from "./helpers";

/** True once the caret sits at the very start of the block whose text is `text`. */
function caretAtStartOf(page: Page, text: string): Promise<boolean> {
  return page.evaluate((want) => {
    const editor = (
      window as unknown as {
        __amlEditor?: {
          state: {
            selection: { $from: { parentOffset: number; parent: { textContent: string } } };
          };
        };
      }
    ).__amlEditor;
    if (!editor) return false;
    const { $from } = editor.state.selection;
    return $from.parentOffset === 0 && $from.parent.textContent === want;
  }, text);
}

const mod = process.platform === "darwin" ? "Meta" : "Control";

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

const figure = async (el: Locator) => Number((await el.innerText()).replace(/[^\d]/g, ""));

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
});

async function openProject(page: Page) {
  await page.getByTestId("overview-project-The Salt Road").click();
  await expect(page.getByTestId("binder")).toBeVisible();
}

/** The Binder's rows, in the order they are read. */
async function binderOrder(page: Page): Promise<string[]> {
  return page.getByTestId("binder-rows").locator("[data-testid^='binder-']").allInnerTexts();
}

/** The names on the cards of one group of the Corkboard, in the order they are laid out. */
async function cardNames(group: Locator): Promise<string[]> {
  return group
    .locator("[data-path]")
    .evaluateAll((cards) =>
      cards.map((c) => (c.getAttribute("data-path") ?? "").split("/").pop()?.replace(".md", "")),
    ) as Promise<string[]>;
}

/** The Binder order the Project's manifest holds. */
async function manifestBinder(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (
        window as unknown as { __amlMockManifests: Map<string, { binder: string[] }> }
      ).__amlMockManifests.get("The Salt Road")?.binder ?? [],
  );
}

/** The settle (2 s) plus the save debounce (1 s), with room for the rename to land. */
const RENAMED = { timeout: 8000 };

test("a Project opens into its Binder, and the Browser becomes the book", async ({ page }) => {
  await openProject(page);

  // The Browser's first tab is the book now, and the Project is named in the top bar.
  await expect(page.getByTestId("left-view-folio")).toHaveText("Binder");
  await expect(page.getByTestId("project-tab")).toContainText("The Salt Road");
  await expect(page.getByTestId("project-dashboard")).toBeVisible();

  // Parts and documents, nested, in the Browser's order until the manifest says otherwise.
  expect((await binderOrder(page)).map((t) => t.split("\n")[0])).toEqual([
    "part one",
    "01 Arrival",
    "02 The road",
    "part two",
    "03 Salt",
    "Three",
  ]);
  expect(await figure(page.getByTestId("project-documents"))).toBe(4);
  expect(await figure(page.getByTestId("project-parts"))).toBe(2);

  // Leaving puts the whole Folio back.
  await page.getByTestId("binder-leave").click();
  await expect(page.getByTestId("folio-tree")).toBeVisible();
  await expect(page.getByTestId("project-tab")).toHaveCount(0);
});

test("dragging in the Binder changes the order, and the order is the manifest's", async ({
  page,
}) => {
  await openProject(page);
  const road = page.getByTestId("binder-part one/02 The road.md");
  const arrival = page.getByTestId("binder-part one/01 Arrival.md");
  // Onto the top of the row above: "put this before that".
  await road.dragTo(arrival, { targetPosition: { x: 40, y: 2 } });

  const after = ["part one", "02 The road", "01 Arrival", "part two", "03 Salt", "Three"];
  expect((await binderOrder(page)).map((t) => t.split("\n")[0])).toEqual(after);

  // Out of the Project and back in: the order came from the file, not from the screen.
  await page.getByTestId("binder-leave").click();
  await openProject(page);
  expect((await binderOrder(page)).map((t) => t.split("\n")[0])).toEqual(after);
});

test("a document can be left out of the compile without leaving the Project", async ({ page }) => {
  await openProject(page);
  const words = await figure(page.getByTestId("project-words"));
  const included = await figure(page.getByTestId("project-included"));
  expect(included).toBe(words);

  await page.getByTestId("include-part one/02 The road.md").click();
  await expect(page.getByTestId("binder-part one/02 The road.md")).toHaveAttribute("data-out", "");
  expect(await figure(page.getByTestId("project-excluded"))).toBe(1);
  // Its words are still the Project's; they are simply not the book's.
  expect(await figure(page.getByTestId("project-words"))).toBe(words);
  expect(await figure(page.getByTestId("project-included"))).toBeLessThan(included);

  // Excluding a part excludes what is under it.
  await page.getByTestId("include-part two").click();
  await expect(page.getByTestId("binder-part two/03 Salt.md")).toHaveAttribute("data-out", "");
});

test("a synopsis typed on a card is written into the note's own front matter", async ({ page }) => {
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();

  const card = page.getByTestId("card-part one/01 Arrival.md");
  await expect(card).toContainText("She reaches the salt flats at dusk.");

  const synopsis = page.getByTestId("synopsis-part one/02 The road.md");
  await synopsis.fill("They walk east for three days.");
  await synopsis.blur();
  await page.getByTestId("status-part one/02 The road.md").fill("revised");
  await page.getByTestId("status-part one/02 The road.md").press("Enter");

  await expect
    .poll(async () => (await mockNotes(page))["The Salt Road/part one/02 The road.md"])
    .toContain("synopsis: They walk east for three days.");
  const text = (await mockNotes(page))["The Salt Road/part one/02 The road.md"] ?? "";
  // The status changed in place; the body is untouched.
  expect(text).toContain("status: revised");
  expect(text).toContain("# The road");
  expect(text).not.toContain("status: drafting");
});

test("the Project's goal lives with the Project, and the dashboard does the arithmetic", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("project-target").fill("1000");
  await page.getByTestId("project-target").press("Enter");
  await expect(page.getByTestId("project-goal")).toContainText("of 1,000");

  await page.getByTestId("project-title").fill("The Salt Road — draft two");
  await page.getByTestId("project-title").press("Enter");
  await expect(page.getByTestId("project-tab")).toContainText("draft two");

  // A part's words, as a share of the longest part.
  await expect(page.getByTestId("project-part-part one")).toBeVisible();
  await expect(page.getByTestId("project-statuses")).toContainText("drafting");
});

test("any folder becomes a Project, with what is already inside it", async ({ page }) => {
  await page
    .getByTestId("folio-tree")
    .getByText("journal", { exact: true })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Make this a Project" }).click();

  await expect(page.getByTestId("binder")).toBeVisible();
  await expect(page.getByTestId("project-tab")).toContainText("journal");
  await expect(page.getByTestId("binder-2026-09-09.md")).toBeVisible();
  await expect(page.getByTestId("overview-project-journal")).toHaveCount(0); // the screen is up
});

test("Split at Cursor puts the rest of the note in a document of its own", async ({ page }) => {
  await page.getByTestId("folio-tree").getByText("chapters").click();
  await page.getByTestId("folio-tree").getByText("03 Influence networks").click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("03 Influence networks");

  // The caret at the top of "## Three properties": everything from there is the new document.
  // The editor focuses itself a frame after mounting, so wait for that before clicking into it.
  await waitForEditor(page);
  await page.getByTestId("note-editor").locator("h2").first().click();
  // ProseMirror adopts a clicked caret asynchronously, so Home is pressed until it lands.
  await expect
    .poll(
      async () => {
        await page.keyboard.press(LINE_START);
        return caretAtStartOf(page, "Three properties");
      },
      { message: "caret at the heading" },
    )
    .toBe(true);
  await page.keyboard.press(`${mod}+Shift+K`);

  // The new document is named after the heading it begins with, and is the one you are in.
  await expect(page.getByRole("tab", { selected: true })).toContainText("Three properties");
  const notes = await mockNotes(page);
  expect(notes["Thesis/chapters/Three properties.md"]).toContain("## Three properties");
  expect(notes["Thesis/chapters/03 Influence networks.md"]).not.toContain("Three properties");
  // The half that moved is on disk before the half it came from is shortened.
  expect(notes["Thesis/chapters/03 Influence networks.md"]).toContain("# Influence networks");
});

test("three cards are named in a row on the Corkboard, and stay where they were put", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();
  const partOne = page.getByTestId("corkboard-group-part one");

  // Names whose alphabetical order is not the order they are typed in: a card the manifest
  // had never listed would sort by its name.
  await page.getByTestId("add-card-part one").click();
  const field = page.getByTestId("new-card-name");
  for (const name of ["Zebra crossing", "Midnight", "An ambush"]) {
    await field.fill(name);
    await field.press("Enter");
    // Ready for the next one: empty, and still holding the caret.
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  const added = ["01 Arrival", "02 The road", "Zebra crossing", "Midnight", "An ambush"];
  await expect.poll(() => cardNames(partOne)).toEqual(added);

  // Nothing was opened and nowhere was gone to.
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  const notes = await mockNotes(page);
  expect(notes["The Salt Road/part one/Midnight.md"]).toBe("");

  // Escape puts the field away, and the Corkboard is still what is on screen.
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(page.getByTestId("add-card-part one")).toBeVisible();
  await expect(page.getByTestId("corkboard")).toBeVisible();

  // Renamed — to a name that would sort first — the card does not move.
  await partOne.locator('[data-path$="/Midnight.md"]').getByTestId("corkboard-card-menu").click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("card-rename").fill("Aardvark at noon");
  await page.getByTestId("card-rename").press("Enter");
  const renamed = ["01 Arrival", "02 The road", "Zebra crossing", "Aardvark at noon", "An ambush"];
  await expect.poll(() => cardNames(partOne)).toEqual(renamed);
  await expect(page.getByTestId("corkboard")).toBeVisible();

  // The Binder beside it agrees, and so does the manifest — which is where the order lives.
  expect((await binderOrder(page)).map((t) => t.split("\n")[0]).slice(0, 6)).toEqual([
    "part one",
    ...renamed,
  ]);
  expect((await manifestBinder(page)).filter((rel) => rel.startsWith("part one/"))).toEqual([
    "part one/01 Arrival.md",
    "part one/02 The road.md",
    "part one/Zebra crossing.md",
    "part one/Aardvark at noon.md",
    "part one/An ambush.md",
    // The line the renamed card left behind names nothing, and is ignored.
    "part one/Midnight.md",
  ]);

  // Out of the Project and back in: it came from the file, not from the screen.
  await page.getByTestId("binder-leave").click();
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();
  await expect.poll(() => cardNames(page.getByTestId("corkboard-group-part one"))).toEqual(renamed);
});

test("cards in no part are added under a heading that says what they are", async ({ page }) => {
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();

  // "Three" comes after both parts; it used to sit under "Before the first part".
  const loose = page.getByTestId("corkboard-group-").last();
  await expect(loose.locator("h3")).toContainText("Not in a part");
  await expect(page.getByTestId("corkboard")).not.toContainText("Before the first part");

  await page.getByTestId("add-card-").last().click();
  await page.getByTestId("new-card-name").fill("A loose idea");
  await page.getByTestId("new-card-name").press("Enter");
  await page.getByTestId("new-card-name").fill("Another");
  await page.getByTestId("new-card-name").press("Enter");
  await expect.poll(() => cardNames(loose)).toEqual(["Three", "A loose idea", "Another"]);
  expect(Object.keys(await mockNotes(page))).toContain("The Salt Road/A loose idea.md");
});

test("the card menu renames a card on the Corkboard and puts it on a thread", async ({ page }) => {
  await openProject(page);
  // A thread to tick: they are named on the Threads screen.
  await page.getByTestId("project-tab-threads").click();
  await page.getByTestId("thread-add").click();
  await page.getByTestId("thread-name-input").fill("Romance");
  await page.getByTestId("thread-name-input").press("Enter");
  await page.getByTestId("project-tab-corkboard").click();

  const road = page.getByTestId("card-part one/02 The road.md");
  await expect(road).toHaveAttribute("data-path", "The Salt Road/part one/02 The road.md");
  await road.getByTestId("corkboard-card-menu").click();
  // The same things in the same order as a card on a thread and a row in the Binder.
  await expect(page.getByTestId("card-menu").getByRole("menuitem")).toHaveText([
    "Open",
    "Rename",
    "Threads",
    "Leave out of the compile",
    "Move to Trash…",
  ]);
  await page.getByRole("menuitem", { name: "Threads" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Romance" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Romance" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect
    .poll(async () => (await mockNotes(page))["The Salt Road/part one/02 The road.md"])
    .toContain("threads: [Romance]");

  // Renamed in place, by right-click this time: the title becomes a field and the card stays.
  await road.getByTitle("02 The road — double-click to open").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("card-rename").fill("02 East");
  await page.getByTestId("card-rename").press("Enter");
  const east = page.getByTestId("card-part one/02 East.md");
  await expect(east).toBeVisible();
  await expect(page.getByTestId("corkboard")).toBeVisible();
  const notes = await mockNotes(page);
  expect(notes["The Salt Road/part one/02 East.md"]).toContain("# The road");
  expect(notes["The Salt Road/part one/02 The road.md"]).toBeUndefined();
  // It kept its place between its neighbours.
  expect(await cardNames(page.getByTestId("corkboard-group-part one"))).toEqual([
    "01 Arrival",
    "02 East",
  ]);

  // A Binder row has the same menu, with what only a part can be given in place of Open.
  await page.getByTestId("binder-part one/02 East.md").click({ button: "right" });
  await expect(page.getByTestId("card-menu").getByRole("menuitem")).toHaveText([
    "Open",
    "Rename",
    "Threads",
    "Leave out of the compile",
    "Move to Trash…",
  ]);
  await page.keyboard.press("Escape");
  await page.getByTestId("binder-part two").click({ button: "right" });
  await expect(page.getByTestId("card-menu").getByRole("menuitem")).toHaveText([
    "New Document",
    "New Part",
    "Rename",
    "Leave out of the compile",
    "Move to Trash…",
  ]);
});

test("renaming the card of the note that is open behind the Corkboard does not leave it", async ({
  page,
}) => {
  await openProject(page);
  // On the Desk a row selects and a double-click opens: open the note on the Page first.
  await page.getByTestId("binder-part one/01 Arrival.md").dblclick();
  await expect(page.getByRole("tab", { selected: true })).toContainText("01 Arrival");
  // The Binder's own button on the Page shows the Corkboard, on the note's card.
  await page.getByTestId("open-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();

  await page.getByTestId("card-part one/01 Arrival.md").getByTestId("corkboard-card-menu").click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("card-rename").fill("01 Dusk");
  await page.getByTestId("card-rename").press("Enter");

  // The card is still on the Corkboard, selected, under its new name, and nobody went
  // anywhere: a rename is not a note being opened.
  await expect(page.getByTestId("card-part one/01 Dusk.md")).toBeVisible();
  await expect(page.getByTestId("corkboard")).toBeVisible();

  // Opening one still is how you leave (the tabs are the Page's: the one for the renamed
  // note followed the file to its new name).
  await page
    .getByTestId("card-part one/02 The road.md")
    .getByTitle("02 The road — double-click to open")
    .dblclick();
  await expect(page.getByTestId("corkboard")).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("02 The road");
  await expect(page.getByRole("tab").filter({ hasText: "01 Dusk" })).toHaveCount(1);
});

test("a document left out of the compile is still out after it is renamed", async ({ page }) => {
  await openProject(page);
  await page.getByTestId("include-part one/02 The road.md").click();
  await expect(page.getByTestId("binder-part one/02 The road.md")).toHaveAttribute("data-out", "");

  await page.getByTestId("binder-part one/02 The road.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("binder-rename").fill("02 East");
  await page.getByTestId("binder-rename").press("Enter");

  await expect(page.getByTestId("binder-part one/02 East.md")).toHaveAttribute("data-out", "");
  // And the Dashboard it was renamed beside is still up.
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
});

test("a card can be dropped into a part that has no cards", async ({ page }) => {
  // Tall enough for the whole Corkboard: a page that scrolls under a held card puts a
  // different card under the pointer, which is the test's problem and not the app's.
  await page.setViewportSize({ width: 1280, height: 1600 });
  await openProject(page);
  await page.getByTestId("binder-add-part").click();
  await page.getByTestId("add-to-binder").fill("part three");
  await page.getByTestId("add-to-binder").press("Enter");
  await page.getByTestId("add-to-binder").press("Escape");
  await page.getByTestId("project-tab-corkboard").click();

  const empty = page.getByTestId("corkboard-group-part three");
  await expect(empty.locator("[data-path]")).toHaveCount(0);
  // Picked up by its edge: the middle of a card is its synopsis, where a drag selects text.
  await page
    .getByTestId("card-part two/03 Salt.md")
    .dragTo(empty.locator("h3"), { sourcePosition: { x: 5, y: 5 } });
  await expect.poll(() => cardNames(empty)).toEqual(["03 Salt"]);
  expect(Object.keys(await mockNotes(page))).toContain("The Salt Road/part three/03 Salt.md");
});

// WP-5.12: Label is retired from the card, and a Type is chosen where it used to be typed.
test("a card offers the Folio's Types, not a free-text label, and a status offers the ones in use", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("label-part one/02 The road.md")).toHaveCount(0);
  const type = page.getByTestId("type-part one/02 The road.md");
  await expect(type).toHaveValue("");
  await expect(type.locator("option").first()).toHaveText("No type");
  const statuses = await page.getByTestId("status-part one/02 The road.md").getAttribute("list");
  expect(
    await page
      .locator(`[id="${statuses}"] option`)
      .evaluateAll((options) => options.map((o) => o.getAttribute("value"))),
  ).toEqual(["drafting", "revised"]);
});

test("a part is named in place in the Binder, and never called New folder", async ({ page }) => {
  await openProject(page);
  await expect(page.getByTestId("project-dashboard")).toBeVisible();

  await page.getByTestId("binder-add-part").click();
  const field = page.getByTestId("add-to-binder");
  await expect(field).toBeFocused();
  // Nothing exists until it has a name.
  expect(Object.keys(await mockNotes(page)).some((p) => p.includes("New folder"))).toBe(false);
  await expect(page.getByTestId("binder")).not.toContainText("New folder");

  await field.fill("part three");
  await field.press("Enter");
  await expect(page.getByTestId("binder-part three")).toBeVisible();
  // Open for the next part, and the screen that was up is still up.
  await expect(field).toHaveValue("");
  await field.fill("an afterword");
  await field.press("Enter");
  await expect(page.getByTestId("binder-an afterword")).toBeVisible();
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
  await expect(page.getByTestId("binder")).not.toContainText("New folder");
  expect(await figure(page.getByTestId("project-parts"))).toBe(4);
  // At the end, in the order they were named — not sorted in among the others.
  expect((await binderOrder(page)).map((t) => t.split("\n")[0]).slice(-3)).toEqual([
    "Three",
    "part three",
    "an afterword",
  ]);

  // A document for the new part, from the part's own menu: named under it, and with a
  // Project screen up it is made without being opened.
  await page.getByTestId("binder-part three").click({ button: "right" });
  await page.getByRole("menuitem", { name: "New Document" }).click();
  await field.fill("07 The pans");
  await field.press("Enter");
  await expect(page.getByTestId("binder-part three/07 The pans.md")).toBeVisible();
  await field.press("Escape");
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);

  // On the Page a new document is for writing in: it is named, then opened. (⇧⌘L: with
  // nothing selected on the Desk, that is the Page as it was.)
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(page.getByTestId("layout-toggle")).toHaveText("Page");
  await page.getByTestId("binder-add-document").click();
  await field.fill("Coda");
  await field.press("Enter");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Coda");
  await expect(field).toHaveCount(0);
  expect((await binderOrder(page)).map((t) => t.split("\n")[0]).at(-1)).toBe("Coda");
});

test("an Untitled note made inside a Project names itself from its heading", async ({ page }) => {
  await openProject(page);
  await page.getByTestId("binder-part one/01 Arrival.md").dblclick();
  await waitForEditor(page);

  // ⌘N beside the open document. The Binder is the Browser here, so the name field it
  // would have had in the Folio tree is on its row in the Binder.
  await page.keyboard.press(`${mod}+N`);
  await expect(page.getByRole("tab", { selected: true })).toContainText("Untitled");
  await expect(page.getByTestId("binder-rename")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("binder-part one/Untitled.md")).toBeVisible();

  await page.getByTestId("note-editor").locator(".ProseMirror").click();
  await page.keyboard.type("# The crossing");
  await expect(page.getByRole("tab", { selected: true })).toContainText("The crossing", RENAMED);
  await expect(page.getByTestId("binder-part one/The crossing.md")).toBeVisible();
  const paths = Object.keys(await mockNotes(page));
  expect(paths).toContain("The Salt Road/part one/The crossing.md");
  expect(paths).not.toContain("The Salt Road/part one/Untitled.md");
});

test("an Untitled note names itself with the Browser closed, and no rename is left waiting", async ({
  page,
}) => {
  // Nothing would show the Browser's name field, so none is asked for: one left asked-for
  // and never shown is what used to hold the title back for good.
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  await expect(page.getByTestId("panel-left")).toHaveCount(0);
  await page.keyboard.press(`${mod}+N`);
  await expect(page.getByRole("tab", { selected: true })).toContainText("Untitled");

  await page.getByTestId("note-editor").locator(".ProseMirror").click();
  await page.keyboard.type("# Loose ends");
  await expect(page.getByRole("tab", { selected: true })).toContainText("Loose ends", RENAMED);

  // And opening the Browser afterwards does not find a rename field waiting in it.
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  await expect(page.getByTestId("folio-tree")).toContainText("Loose ends");
  await expect(page.getByTestId("rename-field")).toHaveCount(0);
});
