import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { clickEndOf, waitForEditor } from "./helpers";

/** WP-5.13: places where two features answered one question differently, made to agree. */

const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;

/** The cases the editor's counter and the index's are both held to (`wordcount.test.ts`, `words.rs`). */
const CASES: { name: string; markdown: string; words: number }[] = JSON.parse(
  readFileSync("src/lib/wordcount.cases.json", "utf8"),
);

type Notes = Map<string, { text: string; mtime: number }>;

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

async function openDocument(page: Page, name: string) {
  // On the Desk a click selects; a double-click is what opens (WP-5.12).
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

test("a property is edited in one place: the Project section's status is not also in Properties, and Properties cannot undo it", async ({
  page,
}) => {
  await openProject(page);
  await openDocument(page, "01 Arrival");
  await page.getByRole("button", { name: "Context" }).click();
  const section = page.getByTestId("project-context");
  const properties = page.getByTestId("properties-panel");

  // The card's fields are the Project section's; Properties lists what is left — which, since
  // Label was retired (WP-5.12), includes a `label:` a note still has.
  await expect(section.getByTestId("project-context-status")).toHaveValue("drafting");
  for (const key of ["status", "synopsis"]) {
    await expect(properties.getByRole("textbox", { name: key, exact: true })).toHaveCount(0);
  }
  await expect(properties.getByRole("textbox", { name: "label", exact: true })).toHaveValue(
    "Scene",
  );
  await properties.getByLabel("New property name").fill("pov");
  await properties.getByRole("button", { name: "Add" }).click();
  const pov = properties.getByRole("textbox", { name: "pov", exact: true });
  await pov.fill("Mara");
  await pov.press("Enter");

  // Changed in the Project section, then a Properties field clicked into and out of: it
  // used to hold the text it was first drawn with, and leaving it wrote that back.
  await section.getByTestId("project-context-status").fill("revised");
  await section.getByTestId("project-context-status").press("Enter");
  await pov.click();
  await section.getByTestId("project-context-synopsis").click();
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 4000 });
  const text = (await notes(page))[ARRIVAL] ?? "";
  expect(text).toContain("status: revised");
  expect(text).toContain("pov: Mara");

  // The YAML view is still the whole of the front matter.
  await page.getByTestId("properties-raw").click();
  await expect(page.getByLabel("Front matter YAML")).toHaveValue(/status: revised/);
  await expect(page.getByLabel("Front matter YAML")).toHaveValue(/synopsis: She reaches/);
});

test("a card edited on the Corkboard while its note has unsaved typing keeps both", async ({
  page,
}) => {
  await openProject(page);
  await openDocument(page, "01 Arrival");
  await clickEndOf(page, "p");
  await page.keyboard.type(" Unsaved words.");
  // Inside the second the editor waits before it saves: the card's write used to land first,
  // and the save that followed was the note as it stood before the card changed.
  await page.keyboard.press("ControlOrMeta+Shift+c");
  const status = page.getByTestId("status-part one/01 Arrival.md");
  await status.fill("revised");
  await status.press("Enter");
  await expect.poll(async () => (await notes(page))[ARRIVAL]).toContain("status: revised");
  // Long enough for a save that was still waiting to have happened.
  await page.waitForTimeout(1500);
  const text = (await notes(page))[ARRIVAL] ?? "";
  expect(text).toContain("Unsaved words.");
  expect(text).toContain("status: revised");
});

test("the graph draws a Project's notes as the Project's, and a Bounding still comes first", async ({
  page,
}) => {
  await page.keyboard.press("ControlOrMeta+Shift+G");
  await expect(page.getByTestId("graph-canvas")).toBeVisible();
  const key = page.getByTestId("graph-key");
  // The Bounding made by hand, then the book — by its title, and said to be a Project —
  // and only the notes that are in neither are loose.
  await expect(key.getByRole("button").nth(0)).toHaveText("Academic2");
  await expect(key.getByRole("button").nth(1)).toHaveText("The Salt RoadProject3");
  await expect(key.getByRole("button").nth(2)).toHaveText("In no Bounding or Project2");
});

test("New Character Note from the palette goes to the story bible, where Appearances counts it", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("bible-add").click();
  await expect(page.getByTestId("appearances")).toBeVisible();
  await openDocument(page, "01 Arrival");

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByTestId("palette-input").fill("New character Note");
  await page.keyboard.press("Enter");
  // In the bible's own folder for the Type — where Appearances' + Character puts one — and
  // not beside the chapter that happened to be open.
  const made = `${PROJECT}/bible/character/character.md`;
  await expect.poll(async () => Object.keys(await notes(page))).toContain(made);
  expect(Object.keys(await notes(page))).not.toContain(`${PROJECT}/part one/character.md`);
  expect((await notes(page))[made]).toContain("type: character");
  // It is about the book, not in it.
  await expect(page.getByTestId("binder")).not.toContainText("character");

  // The manuscript names it, and Appearances — which reads only the bible — finds it.
  await page.evaluate((path) => {
    const all = (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes;
    const road = all.get(path);
    if (road) all.set(path, { text: `${road.text}\nA character walks in.\n`, mtime: Date.now() });
  }, `${PROJECT}/part one/02 The road.md`);
  await page.keyboard.press("ControlOrMeta+Shift+a");
  const row = page.getByTestId("appearances-row").filter({ hasText: "character" });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("appearances-summary")).toHaveText(
    "in 1 of 3 · last seen in part one",
  );
});

test("a name typed into a View's new row and clicked away from makes the row", async ({ page }) => {
  await page.getByTestId("new-view").click();
  await page.getByTestId("view-query").fill("type:chapter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-row")).toHaveCount(1);

  await page.getByTestId("view-new-row").click();
  await page.getByTestId("view-new-name").fill("05 Findings");
  // Not Enter: a click somewhere else, which is how a name is finished everywhere in AML.
  await page.getByTestId("view-table").click();
  await expect(page.getByTestId("view-row")).toHaveCount(2);
  await expect(page.getByTestId("view-table")).toContainText("05 Findings");
  expect((await notes(page))["05 Findings.md"]).toContain("type: chapter");
  await expect(page.getByTestId("view-new-name")).toHaveCount(0);

  // An empty field that is left makes nothing, and Escape throws away what was typed.
  await page.getByTestId("view-new-row").click();
  await page.getByTestId("view-table").click();
  await expect(page.getByTestId("view-new-name")).toHaveCount(0);
  await page.getByTestId("view-new-row").click();
  await page.getByTestId("view-new-name").fill("Not this one");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("view-new-name")).toHaveCount(0);
  await expect(page.getByTestId("view-row")).toHaveCount(2);
});

test("the status bar and the Binder count a note the same way, whatever is in it", async ({
  page,
}) => {
  // Front matter, a heading, lists, a quote, a callout, a table, a code fence, a comment and
  // CJK, all in one note. The index's old rule — what stands between spaces — made it 63.
  const all = CASES.find((c) => c.name === "everything at once");
  if (!all) throw new Error("the shared case is missing");
  await page.evaluate(
    ([path, text]) => {
      const m = (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes;
      m.set(path as string, { text: text as string, mtime: Date.now() });
    },
    [ARRIVAL, all.markdown],
  );
  await openProject(page);
  await openDocument(page, "01 Arrival");

  // The status bar counts the document in the editor; the Binder's figure is the index's,
  // counted from the file. They are one rule now, so they are one number.
  await expect(page.getByTestId("word-count")).toHaveText(`${all.words} words`);
  await expect(page.getByTestId("binder-part one/01 Arrival.md")).toHaveText(
    new RegExp(`01 Arrival\\D*${all.words}$`),
  );
});

test("a chapter's Goals show the book's goal under its own", async ({ page }) => {
  await openProject(page);
  // The Salt Road's target is 90,000 words, and the Dashboard says how far along it is.
  const dashboard = (await page.getByTestId("project-dashboard").textContent()) ?? "";
  const written = Number(/([\d,]+) of 90,000/.exec(dashboard)?.[1]?.replace(/,/g, ""));
  expect(written).toBeGreaterThan(0);

  await openDocument(page, "01 Arrival");
  const context = page.getByRole("button", { name: "Context", exact: true });
  await context.click();
  // The same figure, under the note's own goal and named as the book's.
  const book = page.getByTestId("goals-project-count");
  await expect(book).toHaveText(`${written} of 90,000 words in The Salt Road`);

  // It counts this chapter as it stands, so it moves with the typing rather than a save.
  await page.getByRole("button", { name: "Close Context" }).click();
  await clickEndOf(page, "p");
  await page.keyboard.type(" One two three.");
  await context.click();
  await expect(book).toHaveText(`${written + 3} of 90,000 words in The Salt Road`);
});

test("a note in no Project has no book's goal", async ({ page }) => {
  await page.getByTestId("folio-tree").getByText("Inbox", { exact: true }).click();
  await waitForEditor(page);
  await page.getByRole("button", { name: "Context" }).click();
  await expect(page.getByTestId("goals-panel")).toBeVisible();
  await expect(page.getByTestId("goals-project")).toHaveCount(0);
});

test("the two lists of where a character is named each say whose answer they are", async ({
  page,
}) => {
  await openProject(page);
  await page.getByTestId("bible-add").click();
  await page.getByTestId("bible-new-character").click();
  await page.getByTestId("bible-new-name").fill("Mara");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page
    .getByTestId("appearances-row")
    .filter({ hasText: "Mara" })
    .getByRole("button", { name: "Mara" })
    .dblclick();
  await waitForEditor(page);
  await page.getByRole("button", { name: "Context" }).click();

  await expect(page.getByTestId("project-context-rule")).toHaveText(
    "The story bible reads the manuscript for this name and its aliases, spelled and capitalised as they are here.",
  );
  await expect(page.getByTestId("mentions-rule")).toHaveText(
    "Any note in the Folio naming this one.",
  );
});
