import { expect, type Locator, type Page, test } from "@playwright/test";
import { clickEndOf, waitForEditor } from "./helpers";

/**
 * WP-5.12 piece C: the Outliner lens, ⌥-arrows that move the thing, and Label retired in
 * favour of Type.
 */

const mod = process.platform === "darwin" ? "Meta" : "Control";
const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;
const ROAD = `${PROJECT}/part one/02 The road.md`;
const SALT = `${PROJECT}/part two/03 Salt.md`;
const ARRIVAL_REL = "part one/01 Arrival.md";
const ROAD_REL = "part one/02 The road.md";

type Notes = Map<string, { text: string; mtime: number }>;

async function notes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const m = (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes;
    return Object.fromEntries([...m.entries()].map(([k, v]) => [k, v.text]));
  });
}

const selectedRefs = (page: Page) =>
  page
    .locator("[data-ref][data-selected]")
    .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute("data-ref")))]);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(page.getByTestId("desk")).toBeVisible();
});

async function toOutliner(page: Page) {
  await page.getByTestId("project-tab-outliner").click();
  await expect(page.getByTestId("outliner")).toBeVisible();
}

const rows = (page: Page): Promise<string[]> =>
  page
    .getByTestId("outliner-row")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-path") ?? ""));

const row = (page: Page, rel: string): Locator =>
  page.locator(`[data-testid="outliner-row"][data-rel="${rel}"]`);

/** A card's title, which is what a click on a card means: the middle of one is a field. */
const cardTitle = (page: Page, rel: string) =>
  page
    .getByTestId(`card-${rel}`)
    .getByRole("button", { name: (rel.split("/").pop() ?? "").replace(/\.md$/, ""), exact: true });

const cardOrder = (page: Page): Promise<string[]> =>
  page
    .locator('[data-testid^="card-part one/"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-path") ?? ""));

test("the Outliner is the Binder's order with parts as headings, and In compile is the Binder's tick", async ({
  page,
}) => {
  await toOutliner(page);
  const order = await rows(page);
  expect(order.slice(0, 3)).toEqual([ARRIVAL, ROAD, SALT]);
  await expect(page.getByTestId("outliner-part")).toHaveText([
    "part one",
    "part two",
    "Not in a part",
  ]);
  await expect(page.getByTestId("outliner-sort-compile")).toHaveText("In compile");
  await expect(page.getByTestId("outliner-sort-target_words")).toHaveText("Target");

  // The tick is the Binder's: the same call, so the Binder's own mark follows it.
  const tick = page.getByTestId(`outliner-compile-${ROAD_REL}`);
  await expect(tick).toBeChecked();
  await tick.click();
  await expect(tick).not.toBeChecked();
  await expect(page.getByTestId(`include-${ROAD_REL}`)).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, ROAD_REL)).toHaveAttribute("data-out", "");
  const manifest = await page.evaluate(
    (p) =>
      (
        window as unknown as { __amlMockManifests: Map<string, { exclude: string[] }> }
      ).__amlMockManifests.get(p)?.exclude,
    PROJECT,
  );
  expect(manifest).toEqual([ROAD_REL]);
  await tick.click();
  await expect(page.getByTestId(`include-${ROAD_REL}`)).toHaveAttribute("aria-pressed", "true");
});

test("a header sorts, and a third click is Binder order again", async ({ page }) => {
  await toOutliner(page);
  const binder = await rows(page);
  const words = async () =>
    page
      .locator('[data-testid="outliner-row"] [data-key="words"]')
      .evaluateAll((els) => els.map((el) => Number((el.textContent ?? "").replace(/,/g, ""))));

  await page.getByTestId("outliner-sort-words").click();
  await expect(page.getByTestId("outliner-sort-words")).toHaveAttribute("data-sorted", "ascending");
  const ascending = await words();
  expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
  // Sorted, the parts are not headings any more: the rows are no longer in them.
  await expect(page.getByTestId("outliner-part")).toHaveCount(0);

  await page.getByTestId("outliner-sort-words").click();
  await expect(page.getByTestId("outliner-sort-words")).toHaveAttribute(
    "data-sorted",
    "descending",
  );
  const descending = await words();
  expect(descending).toEqual([...descending].sort((a, b) => b - a));

  await page.getByTestId("outliner-sort-words").click();
  await expect(page.getByTestId("outliner-sort-words")).not.toHaveAttribute("data-sorted", /.+/);
  expect(await rows(page)).toEqual(binder);
  await expect(page.getByTestId("outliner-part")).toHaveCount(3);
});

test("the columns and the sort are this device's: remembered per Project, never written to the Folio", async ({
  page,
}) => {
  await toOutliner(page);
  await page.getByTestId("outliner-sort-title").click();
  await page.getByTestId("outliner-remove-synopsis").click({ force: true });
  await page.getByTestId("outliner-add-column").click();
  await page
    .getByRole("menuitem", { name: "Label" })
    .or(page.getByRole("button", { name: "Label" }))
    .first()
    .click();
  await expect(page.getByTestId("outliner-sort-label")).toBeVisible();
  await expect(page.getByTestId("outliner-sort-synopsis")).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("aml.outliner"));
  expect(stored).toContain('"sort":"title"');
  expect(stored).toContain("label");
  // Nothing in the Folio's own files says so.
  const everything = JSON.stringify(await notes(page));
  expect(everything).not.toContain("outliner");
});

test("a cell of the selected Note, edited while its text has unsaved typing, keeps both", async ({
  page,
}) => {
  await page.getByTestId("binder").getByText("01 Arrival", { exact: true }).dblclick();
  await waitForEditor(page);
  await clickEndOf(page, "p");
  await page.keyboard.type(" Unsaved words.");
  // Inside the second the editor waits before it saves: a write from Rust would land first.
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await toOutliner(page);

  const status = row(page, ARRIVAL_REL).locator('[data-key="status"] button');
  await status.click();
  await page.getByTestId("outliner-cell-input").fill("revised");
  await page.getByTestId("outliner-cell-input").press("Enter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("status: revised");

  // A key the Binder does not carry takes the same road.
  await row(page, ARRIVAL_REL).locator('[data-key="target_words"] button').click();
  await page.getByTestId("outliner-cell-input").fill("2000");
  await page.getByTestId("outliner-cell-input").press("Enter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("target_words: 2000");
  await expect(row(page, ARRIVAL_REL).locator('[data-key="target_words"]')).toHaveText("2000");

  await page.waitForTimeout(1500);
  const text = (await notes(page))[ARRIVAL] ?? "";
  expect(text).toContain("Unsaved words.");
  expect(text).toContain("status: revised");
  expect(text).toContain("target_words: 2000");
  // Nothing changed under the editor's feet: there is no conflict to report.
  await expect(page.getByTestId("desk-conflict")).toHaveCount(0);
});

test("a cell of a Note that is not selected is written, and a Type is chosen, not typed", async ({
  page,
}) => {
  await toOutliner(page);
  await row(page, ROAD_REL).locator('[data-key="synopsis"] button').click();
  await page.getByTestId("outliner-cell-input").fill("Three days east.");
  await page.getByTestId("outliner-cell-input").press("Enter");
  await expect.poll(async () => (await notes(page))[ROAD]).toContain("synopsis: Three days east.");

  const type = page.getByTestId(`outliner-type-${ROAD_REL}`);
  await expect(type).toHaveValue("");
  await type.selectOption("chapter");
  await expect.poll(async () => (await notes(page))[ROAD]).toContain("type: chapter");
  await expect(type).toHaveValue("chapter");
  // And it can be taken off again.
  await type.selectOption("");
  await expect.poll(async () => (await notes(page))[ROAD]).not.toContain("type:");
});

test("Colour by is Type, Status or None: Label is not offered, and a Type has its own colour", async ({
  page,
}) => {
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("colour-by-label")).toHaveCount(0);
  await expect(page.getByTestId("colour-by-type")).toBeVisible();
  await expect(page.getByTestId("colour-by-status")).toBeVisible();
  await expect(page.getByTestId("colour-by-none")).toBeVisible();

  // A card shows its Type and sets it.
  await page.getByTestId(`type-${ROAD_REL}`).selectOption("chapter");
  await expect.poll(async () => (await notes(page))[ROAD]).toContain("type: chapter");
  await page.getByTestId("colour-by-type").click();
  await expect(page.getByTestId(`card-${ROAD_REL}`)).toHaveAttribute("data-tinted", "");
  // Only that card has a Type, so only that card is coloured, and the key says whose.
  await expect(page.getByTestId(`card-${ARRIVAL_REL}`)).not.toHaveAttribute("data-tinted", "");
  await expect(page.getByTestId("corkboard-key")).toHaveText("Chapter");
  // The colour is the Type's own: the one its badge has in the Properties panel.
  const tint = await page
    .getByTestId(`card-${ROAD_REL}`)
    .evaluate((el) => el.style.getPropertyValue("--card-tint"));
  await cardTitle(page, ROAD_REL).click();
  await page.getByTestId("context-properties").locator("summary").click();
  const badge = await page
    .getByTestId("type-badge-chapter")
    .first()
    .evaluate((el) => el.style.getPropertyValue("--type"));
  expect(tint.toLowerCase()).toBe(badge.toLowerCase());
  expect(tint).toMatch(/^#[0-9a-f]{6}$/i);
});

test("a device that coloured by Label colours by Type", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem(
      "aml.project",
      JSON.stringify({ state: { byFolio: {}, colourBy: "label" }, version: 1 }),
    );
  });
  await page.reload();
  const open = page.getByRole("button", { name: "Open Folio…" });
  if (await open.isVisible().catch(() => false)) await open.click();
  // The Layout is the Desk's, so with no Project remembered it offers the Projects there are.
  await page.getByTestId(`desk-project-${PROJECT}`).click();
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("colour-by-type")).toHaveAttribute("aria-pressed", "true");
});

test("no note's label: changes or goes, and a note with one shows it in Properties", async ({
  page,
}) => {
  expect((await notes(page))[ARRIVAL]).toContain("label: Scene");
  await page.getByTestId("project-tab-corkboard").click();
  await cardTitle(page, ARRIVAL_REL).click();
  await expect(page.getByTestId("project-context")).toBeVisible();
  // Not on the card, in the panel's Project section or with several selected.
  await expect(page.getByTestId(`label-${ARRIVAL_REL}`)).toHaveCount(0);
  await expect(page.getByTestId("project-context-label")).toHaveCount(0);

  // Its Status and Type are changed from the panel…
  const section = page.getByTestId("project-context");
  await section.getByTestId("project-context-status").fill("revised");
  await section.getByTestId("project-context-status").press("Enter");
  await section.getByTestId("project-context-type").selectOption("chapter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("type: chapter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("status: revised");
  // …and from the Outliner…
  await toOutliner(page);
  await page.getByTestId(`outliner-type-${ARRIVAL_REL}`).selectOption("");
  await page.getByTestId(`outliner-type-${ARRIVAL_REL}`).selectOption("chapter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("type: chapter");
  // …and the label is exactly what it was: once, with its value, in the file.
  const text = (await notes(page))[ARRIVAL] ?? "";
  expect(text.match(/^label: Scene$/gm)).toHaveLength(1);

  // It is an ordinary property, in Properties.
  await page.getByTestId("context-properties").locator("summary").click();
  await expect(
    page.getByTestId("properties-panel").getByRole("textbox", { name: "label", exact: true }),
  ).toHaveValue("Scene");

  // Several selected: the panel sets Status and Type, and there is no Label.
  await page.getByTestId("project-tab-corkboard").click();
  await cardTitle(page, ARRIVAL_REL).click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByTestId("several-body")).toBeVisible();
  await expect(page.getByTestId("several-type")).toBeVisible();
  await expect(page.getByTestId("several-label")).toHaveCount(0);
  expect((await notes(page))[SALT]).toContain("label: Scene");
});

test("⌥ and an arrow move the card on the Corkboard earlier or later in the Binder", async ({
  page,
}) => {
  await page.getByTestId("project-tab-corkboard").click();
  await cardTitle(page, ARRIVAL_REL).click();
  expect(await cardOrder(page)).toEqual([ARRIVAL, ROAD]);
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => cardOrder(page)).toEqual([ROAD, ARRIVAL]);
  // The selection stays on it, and the Binder is the same order: there is only one.
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`]);
  await expect(page.getByTestId("binder")).toBeVisible();
  const binderOrder = await page
    .getByTestId("binder")
    .locator('[data-testid^="binder-part one/"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  expect(binderOrder).toEqual([`binder-${ROAD_REL}`, `binder-${ARRIVAL_REL}`]);
  // At the end of its part it stays: crossing into another would move a file.
  await page.keyboard.press("Alt+ArrowRight");
  expect(await cardOrder(page)).toEqual([ROAD, ARRIVAL]);
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => cardOrder(page)).toEqual([ARRIVAL, ROAD]);
});

test("⌥ and an arrow move the row in the Outliner, but not while it is sorted", async ({
  page,
}) => {
  await toOutliner(page);
  await row(page, ARRIVAL_REL).locator("th").click();
  const first = async () => (await rows(page)).slice(0, 2);
  expect(await first()).toEqual([ARRIVAL, ROAD]);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(first).toEqual([ROAD, ARRIVAL]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(first).toEqual([ARRIVAL, ROAD]);

  // Sorted, the rows are in some other order and a move would change nothing to be seen.
  await page.getByTestId("outliner-sort-title").click();
  await page.getByTestId("outliner-sort-title").click();
  await page.keyboard.press("Alt+ArrowDown");
  await page.getByTestId("outliner-sort-title").click();
  expect(await first()).toEqual([ARRIVAL, ROAD]);
});

test("⌥ and an arrow send a card to the lane below or above in Threads", async ({ page }) => {
  await page.getByTestId("project-tab-threads").click();
  for (const name of ["Main", "Romance"]) {
    await page.getByTestId("thread-add").click();
    await page.getByTestId("thread-name-input").fill(name);
    await page.getByTestId("thread-name-input").press("Enter");
    await expect(page.locator(`[data-testid="thread-lane"][data-thread="${name}"]`)).toBeVisible();
  }
  const none = page.locator('[data-testid="thread-lane"][data-thread=""]');
  await none.locator(`[data-testid="thread-card"][data-rel="${ARRIVAL_REL}"]`).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toMatch(/threads:\s*\n\s*- Romance/);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toMatch(/threads:\s*\n\s*- Main/);
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).not.toContain("threads");
  // Left and right have nowhere to go: documents are not reordered here.
  await page.keyboard.press("Alt+ArrowRight");
  expect(await selectedRefs(page)).toEqual([`note:${ARRIVAL}`]);
});

test("⌘A selects everything in the lens", async ({ page }) => {
  await toOutliner(page);
  await row(page, ARRIVAL_REL).locator("th").click();
  await page.keyboard.press(`${mod}+a`);
  const count = await page.getByTestId("outliner-row").count();
  expect((await selectedRefs(page)).length).toBe(count);
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "several");
  // In a field it is the field's own.
  await page.keyboard.press("Escape");
  await page.getByTestId("project-tab-corkboard").click();
  await page.keyboard.press(`${mod}+a`);
  expect((await selectedRefs(page)).length).toBe(
    await page.locator('[data-testid^="card-"]').count(),
  );
});
