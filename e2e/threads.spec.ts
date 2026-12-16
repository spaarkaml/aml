import { expect, type Locator, type Page, test } from "@playwright/test";

const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;
const ROAD = `${PROJECT}/part one/02 The road.md`;
const SALT = `${PROJECT}/part two/03 Salt.md`;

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

/** The lane order the Project's manifest holds — the one thing about threads it keeps. */
async function manifestThreads(page: Page): Promise<string[]> {
  return page.evaluate(
    (project) =>
      (
        window as unknown as { __amlMockManifests: Map<string, { threads: string[] }> }
      ).__amlMockManifests.get(project)?.threads ?? [],
    PROJECT,
  );
}

const lane = (page: Page, thread: string): Locator =>
  page.locator(`[data-testid="thread-lane"][data-thread="${thread}"]`);

const card = (within: Locator, name: string): Locator =>
  within.getByTestId("thread-card").filter({ hasText: name });

const laneNames = (page: Page): Promise<string[]> =>
  page.getByTestId("thread-name").allInnerTexts();

async function addThread(page: Page, name: string) {
  await page.getByTestId("thread-add").click();
  await page.getByTestId("thread-name-input").fill(name);
  await page.getByTestId("thread-name-input").press("Enter");
  await expect(lane(page, name)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(page.getByTestId("binder")).toBeVisible();
  await page.getByTestId("project-tab-threads").click();
  await expect(page.getByTestId("threads")).toBeVisible();
});

test("a book with no threads shows every document waiting for one", async ({ page }) => {
  await expect(page.getByTestId("threads-hint")).toBeVisible();
  // The top level of the Binder across: two parts, and a column for what is in neither —
  // headed as the Corkboard heads it, and one column however many such documents there are.
  await expect(page.getByTestId("thread-column")).toHaveText([
    "part one",
    "part two",
    "Not in a part",
  ]);
  expect(await laneNames(page)).toEqual(["No thread"]);
  await expect(lane(page, "").getByTestId("thread-card")).toHaveCount(4);
  await expect(lane(page, "").getByTestId("thread-stats")).toHaveText("4 documents");
  // A card says what happens in it, as far as one line goes.
  await expect(card(lane(page, ""), "01 Arrival")).toContainText(
    "She reaches the salt flats at dusk.",
  );

  // Naming a thread changes no document: it is only a lane, kept in the manifest.
  await addThread(page, "Romance");
  await expect(page.getByTestId("threads-hint")).toHaveCount(0);
  await expect(lane(page, "Romance").getByTestId("thread-stats")).toHaveText("in 0 of 3");
  expect(await manifestThreads(page)).toEqual(["Romance"]);
  expect((await mockNotes(page))[ARRIVAL]).not.toContain("threads");
});

test("threads are added, joined, left and renamed, and the files say so", async ({ page }) => {
  await addThread(page, "Romance");
  await addThread(page, "Main plot");
  expect(await laneNames(page)).toEqual(["Romance", "Main plot", "No thread"]);

  // Two documents onto the thread: one dragged from the last lane, one ticked in its menu.
  await card(lane(page, ""), "01 Arrival").dragTo(lane(page, "Romance"));
  await expect(card(lane(page, "Romance"), "01 Arrival")).toBeVisible();
  await expect(card(lane(page, ""), "01 Arrival")).toHaveCount(0);

  await card(lane(page, ""), "03 Salt").getByTestId("thread-card-menu").click();
  await page.getByRole("menuitem", { name: "Threads" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Romance" }).click();
  await expect(card(lane(page, "Romance"), "03 Salt")).toBeVisible();
  // The menu stays for another tick; Escape puts it away.
  await expect(page.getByRole("menuitemcheckbox", { name: "Romance" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("card-menu")).toHaveCount(0);
  // Present in both parts, absent from the document after them.
  await expect(lane(page, "Romance").getByTestId("thread-stats")).toHaveText(
    "in 2 of 3 · longest gap 1",
  );
  await expect
    .poll(async () => (await mockNotes(page))[SALT])
    .toContain("\nthreads: [Romance]\n---\n");

  // One document on two threads, which is where the strands cross.
  await card(lane(page, "Romance"), "01 Arrival").getByTestId("thread-card-menu").click();
  await page.getByRole("menuitem", { name: "Threads" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Romance" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("menuitemcheckbox", { name: "Main plot" }).click();
  await expect(card(lane(page, "Main plot"), "01 Arrival")).toBeVisible();
  await expect(card(lane(page, "Romance"), "01 Arrival")).toBeVisible();
  await page.keyboard.press("Escape");

  // Dragged to another lane, a card leaves the thread it came from and joins that one.
  await card(lane(page, "Romance"), "03 Salt").dragTo(lane(page, "Main plot"));
  await expect(card(lane(page, "Main plot"), "03 Salt")).toBeVisible();
  await expect(card(lane(page, "Romance"), "03 Salt")).toHaveCount(0);
  await expect(lane(page, "Romance").getByTestId("thread-stats")).toHaveText(
    "in 1 of 3 · longest gap 2",
  );
  await expect(lane(page, "Main plot").getByTestId("thread-stats")).toHaveText(
    "in 2 of 3 · longest gap 1",
  );

  // Renamed — to a name with a comma in it, which a list has to survive.
  await lane(page, "Romance").getByTestId("thread-lane-menu").click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("thread-name-input").fill("The debt, and who pays");
  await page.getByTestId("thread-name-input").press("Enter");
  await expect(card(lane(page, "The debt, and who pays"), "01 Arrival")).toBeVisible();
  expect(await laneNames(page)).toEqual(["The debt, and who pays", "Main plot", "No thread"]);

  // Read back from the files: each document names its own threads, and the manifest holds
  // nothing but the order of the lanes.
  const notes = await mockNotes(page);
  expect(notes[ARRIVAL]).toContain(
    "\nthreads:\n  - 'The debt, and who pays'\n  - Main plot\n---\n",
  );
  expect(notes[ARRIVAL]).toContain("synopsis: She reaches the salt flats at dusk.");
  expect(notes[ARRIVAL]).toContain("# Arrival");
  expect(notes[SALT]).toContain("\nthreads: [Main plot]\n---\n");
  expect(notes[SALT]).not.toContain("Romance");
  expect(notes[ROAD]).not.toContain("threads");
  expect(await manifestThreads(page)).toEqual(["The debt, and who pays", "Main plot"]);
});

test("lanes are reordered and removed from their own menu", async ({ page }) => {
  await addThread(page, "Romance");
  await addThread(page, "Main plot");
  await card(lane(page, ""), "02 The road").dragTo(lane(page, "Romance"));
  await expect(card(lane(page, "Romance"), "02 The road")).toBeVisible();

  await lane(page, "Main plot").getByTestId("thread-lane-menu").click();
  // The last thread can only go up.
  await expect(page.getByRole("menuitem", { name: "Move down" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await expect.poll(() => laneNames(page)).toEqual(["Main plot", "Romance", "No thread"]);
  expect(await manifestThreads(page)).toEqual(["Main plot", "Romance"]);

  // Removing a thread takes it off the documents that were on it; they are not deleted,
  // they are simply on no thread again.
  await lane(page, "Romance").getByTestId("thread-lane-menu").click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(lane(page, "Romance")).toHaveCount(0);
  await expect(card(lane(page, ""), "02 The road")).toBeVisible();
  expect((await mockNotes(page))[ROAD]).not.toContain("threads");
  expect((await mockNotes(page))[ROAD]).toContain("# The road");
  expect(await manifestThreads(page)).toEqual(["Main plot"]);
});

test("double-clicking a card opens its document, and clicking only selects it", async ({
  page,
}) => {
  await card(lane(page, ""), "03 Salt").getByTitle("03 Salt — double-click to open").click();
  await expect(page.getByTestId("threads")).toBeVisible();
  await expect(card(lane(page, ""), "03 Salt")).toHaveAttribute("data-selected", "");
  await card(lane(page, ""), "03 Salt").getByTitle("03 Salt — double-click to open").dblclick();
  await expect(page.getByRole("tab", { selected: true })).toContainText("03 Salt");
  await expect(page.getByTestId("threads")).toHaveCount(0);
});

test("a card on a thread has the menu every card has, and is renamed where it stands", async ({
  page,
}) => {
  // No threads yet, and the menu is still there: it is the card's, not the threads'.
  const salt = card(lane(page, ""), "03 Salt");
  await expect(salt).toHaveAttribute("data-path", SALT);
  await salt.click({ button: "right" });
  await expect(page.getByTestId("card-menu").getByRole("menuitem")).toHaveText([
    "Open",
    "Rename",
    "Threads",
    "Leave out of the compile",
    "Move to Trash…",
  ]);
  await expect(page.getByRole("menuitem", { name: "Threads" })).toBeDisabled();

  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("thread-card-rename").fill("03 The pans");
  await page.getByTestId("thread-card-rename").press("Enter");
  await expect(card(lane(page, ""), "03 The pans")).toBeVisible();
  // Still on the Threads screen, and it is the file that was renamed.
  await expect(page.getByTestId("threads")).toBeVisible();
  const notes = await mockNotes(page);
  expect(notes[`${PROJECT}/part two/03 The pans.md`]).toContain("# Salt");
  expect(notes[SALT]).toBeUndefined();

  // Left out of the compile from the same menu, and the card says so.
  await card(lane(page, ""), "03 The pans").getByTestId("thread-card-menu").click();
  await page.getByRole("menuitem", { name: "Leave out of the compile" }).click();
  await expect(card(lane(page, ""), "03 The pans")).toHaveAttribute("data-out", "");
});
