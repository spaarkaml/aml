import { expect, type Page, test } from "@playwright/test";

const PROJECT = "The Salt Road";
const MARA = `${PROJECT}/bible/character/Mara.md`;

type Notes = Map<string, { text: string; mtime: number }>;

/** Rewrites a note in the mock Folio, as an edit made and saved in the editor would. */
async function rewrite(page: Page, path: string, change: (text: string) => string) {
  await page.evaluate(
    ([p, fn]) => {
      const notes = (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes;
      const current = notes.get(p as string);
      // biome-ignore lint/security/noGlobalEval: the change is this test's own source
      const next = (0, eval)(`(${fn})`)(current?.text ?? "");
      notes.set(p as string, { text: next, mtime: Date.now() });
    },
    [path, change.toString()],
  );
}

const grid = (page: Page) => page.getByTestId("appearances-grid");
const rowOf = (page: Page, title: string) =>
  page.getByTestId("appearances-row").filter({ hasText: title });
/** The dots on a row, one flag per manuscript column. */
const dots = (page: Page, title: string) =>
  rowOf(page, title)
    .locator("td")
    .evaluateAll((cells) => cells.map((c) => Number(c.getAttribute("data-count")) > 0));

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(page.getByTestId("project-dashboard")).toBeVisible();
});

test("a Project has no story bible until it is asked for; then it has a screen, Templates and Views", async ({
  page,
}) => {
  await expect(page.getByTestId("project-tab-appearances")).toHaveCount(0);
  await page.getByTestId("bible-add").click();

  // Straight to the screen it made, which says what to do with it.
  await expect(page.getByTestId("appearances")).toBeVisible();
  await expect(page.getByTestId("appearances-empty")).toContainText("The story bible is empty");
  await expect(page.getByTestId("project-tab-appearances")).toBeVisible();

  // A View of each Type, scoped to this Project's bible and with the Type's own fields.
  await page.getByTestId("home").click();
  await expect(page.getByTestId("overview-views")).toContainText("Cast");
  await expect(page.getByTestId("overview-views")).toContainText("Places");
  await page.getByTestId("overview-view-cast").click();
  await expect(page.getByTestId("view-query")).toHaveValue(
    `type:character path:"${PROJECT}/bible"`,
  );
});

test("a character is found wherever the manuscript names her — by title, then by an alias", async ({
  page,
}) => {
  await page.getByTestId("bible-add").click();
  await page.getByTestId("bible-new-character").click();
  await page.getByTestId("bible-new-name").fill("Mara");
  await page.keyboard.press("Enter");

  // Made from the Template, in the bible — and given a row here rather than opened: the
  // screen she was named on is still the place to be.
  await expect(rowOf(page, "Mara")).toHaveCount(1);
  await expect(page.getByTestId("appearances")).toBeVisible();
  const text = await page.evaluate(
    (p) => (window as unknown as { __amlMockNotes: Notes }).__amlMockNotes.get(p)?.text ?? "",
    MARA,
  );
  expect(text).toContain("type: character");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("bible-new-name")).toHaveCount(0);

  // Her name on the row selects her; a double-click is what opens the note.
  await rowOf(page, "Mara").getByRole("button", { name: "Mara" }).dblclick();
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Mara");

  // The bible is about the book, not in it: Mara is no document.
  await expect(page.getByTestId("binder")).not.toContainText("Mara");

  // The manuscript says her name in one chapter of part one, and calls her something else
  // in part two.
  await rewrite(page, `${PROJECT}/part one/02 The road.md`, (t) => `${t}\nMara kept the map.\n`);
  await rewrite(
    page,
    `${PROJECT}/part two/03 Salt.md`,
    (t) => `${t}\nThe Surveyor counted it twice.\n`,
  );

  await page.getByTestId("project-tab").click();
  await page.getByTestId("project-tab-appearances").click();
  await expect(grid(page)).toBeVisible();
  await expect(rowOf(page, "Mara")).toHaveCount(1);
  // Columns: part one, part two, and what is in neither ("Three").
  expect(await dots(page, "Mara")).toEqual([true, false, false]);
  await expect(rowOf(page, "Mara").getByTestId("appearances-summary")).toHaveText(
    "in 1 of 3 · last seen in part one",
  );

  // An alias is how one person has two names.
  await rewrite(page, MARA, (t) => t.replace("aliases: []", "aliases: [The Surveyor]"));
  await page.getByTestId("project-tab-corkboard").click();
  await page.getByTestId("project-tab-appearances").click();
  await expect
    .poll(() => dots(page, "Mara"), { message: "the alias is counted" })
    .toEqual([true, true, false]);
  await expect(rowOf(page, "Mara").getByTestId("appearances-summary")).toHaveText(
    "in 2 of 3 · last seen in part two",
  );
});

test("a cast is named in a row without leaving Appearances", async ({ page }) => {
  // The Browser's Story bible section offers one to a Project that has none, and the lens
  // control the Appearances lens once it has.
  await expect(page.getByTestId("project-tab-appearances")).toHaveCount(0);
  await page.getByTestId("bible-add-browser").click();
  await expect(page.getByTestId("appearances")).toBeVisible();
  await expect(page.getByTestId("binder-bible-add")).toHaveCount(0);
  await expect(page.getByTestId("project-tab-appearances")).toBeVisible();

  await page.getByTestId("bible-new-character").click();
  const field = page.getByTestId("bible-new-name");
  for (const name of ["Mara", "Tomas", "Ines"]) {
    await field.fill(name);
    await field.press("Enter");
    // A row for each as it is named, and the field ready for the next.
    await expect(rowOf(page, name)).toHaveCount(1);
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  await expect(page.getByTestId("appearances-row")).toHaveCount(3);
  await expect(page.getByTestId("appearances")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);

  // Another Type without closing anything first: the field becomes that Type's.
  await page.getByTestId("bible-new-place").click();
  await expect(field).toHaveAttribute("placeholder", "Name of the place");
  await field.fill("The flats");
  await field.press("Enter");
  await expect(rowOf(page, "The flats")).toHaveCount(1);
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(page.getByTestId("appearances")).toBeVisible();

  const paths = await page.evaluate(() => [
    ...(window as unknown as { __amlMockNotes: Notes }).__amlMockNotes.keys(),
  ]);
  expect(paths).toEqual(
    expect.arrayContaining([
      MARA,
      `${PROJECT}/bible/character/Tomas.md`,
      `${PROJECT}/bible/character/Ines.md`,
      `${PROJECT}/bible/place/The flats.md`,
    ]),
  );

  // The Binder's own button brings the screen back from the editor.
  await rowOf(page, "Ines").getByRole("button", { name: "Ines" }).dblclick();
  await expect(page.getByTestId("appearances")).toHaveCount(0);
  await page.getByTestId("open-appearances").click();
  await expect(page.getByTestId("appearances-row")).toHaveCount(4);
});
