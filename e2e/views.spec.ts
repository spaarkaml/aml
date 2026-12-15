import { expect, type Page, test } from "@playwright/test";

const ROAD = "The Salt Road/part one/02 The road.md";

/** First run only: after that the app launches back into the Folio by itself. */
async function openFolio(page: Page) {
  const welcome = page.getByRole("button", { name: "Open Folio…" });
  if (await welcome.isVisible().catch(() => false)) await welcome.click();
  await expect(page.getByTestId("breadcrumb")).toContainText("Writing");
}

/** What the mock Folio has on disk for a note — the markdown AML wrote. */
async function written(page: Page, path: string) {
  return page.evaluate((p) => {
    const m = (window as unknown as { __amlMockNotes: Map<string, { text: string }> })
      .__amlMockNotes;
    return m.get(p)?.text ?? null;
  }, path);
}

const rows = (page: Page) => page.getByTestId("view-row");
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openFolio(page);
});

test("a search becomes a View: columns, a sort, a cell edit, and it is still there after a reload", async ({
  page,
}) => {
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await page.getByTestId("search-input").fill("status:drafting");
  await expect(page.getByTestId("search-summary")).toHaveText("3 notes");
  await page.getByTestId("search-save-view").click();

  // The same three notes, as rows.
  const screen = page.getByTestId("view-screen");
  await expect(screen).toBeVisible();
  await expect(page.getByTestId("view-count")).toHaveText("3 notes");
  await expect(rows(page)).toHaveCount(3);

  // A column is a front-matter key the matching notes carry.
  await page.getByTestId("view-add-column").click();
  await page.getByRole("menuitem", { name: "Label", exact: true }).click();
  await expect(row(page, "Arrival").locator('[data-key="label"]')).toHaveText("Scene");
  await page.getByTestId("view-add-column").click();
  await page.getByRole("menuitem", { name: "Words", exact: true }).click();
  await expect(page.getByTestId("view-total")).toBeVisible();

  // Numbers sort as numbers: fewest words first, then most.
  await page.getByTestId("view-sort-words").click();
  await expect(rows(page).first()).toContainText("The road");
  await page.getByTestId("view-sort-words").click();
  await expect(rows(page).first()).toContainText("Influence networks");

  // A cell is the note's own front matter: what is typed here is written there.
  await row(page, "The road").locator('[data-key="label"] button').click();
  await page.getByTestId("view-cell-input").fill("Travel");
  await page.keyboard.press("Enter");
  await expect(row(page, "The road").locator('[data-key="label"]')).toHaveText("Travel");
  expect(await written(page, ROAD)).toContain("label: Travel");
  expect(await written(page, ROAD)).toContain("Three days east");

  await page.getByTestId("view-name").click();
  await page.getByTestId("view-name-input").fill("Drafting");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-name")).toHaveText("Drafting");

  // The View is a file in the Folio, not something this window remembers.
  await page.reload();
  await openFolio(page);
  await page.getByTestId("home").click();
  await page.getByTestId("overview-view-status-drafting").click();
  await expect(page.getByTestId("view-name")).toHaveText("Drafting");
  await expect(page.getByTestId("view-sort-label")).toBeVisible();
  await expect(page.getByTestId("view-sort-words")).toHaveAttribute("data-sorted", "descending");
  await expect(rows(page)).toHaveCount(3);
});

test("a new View waits for a query; a title opens the note; a View is deleted on a second click", async ({
  page,
}) => {
  await page.getByTestId("new-view").click();
  await expect(page.getByTestId("view-empty")).toContainText("Type a query");

  await page.getByTestId("view-query").fill("status:revised");
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press("Enter");

  // A query that matches nothing says so, and one that cannot be parsed says why.
  await page.getByTestId("view-query").fill("status:nothing-has-this");
  await expect(page.getByTestId("view-empty")).toContainText("matches no notes");
  await page.getByTestId("view-query").fill("status:revised");
  await expect(rows(page)).toHaveCount(1);

  // Opening a note is how you leave.
  await page.getByTestId("view-open").click();
  await expect(page.getByTestId("view-screen")).toHaveCount(0);
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Salt");

  // Back through the palette: every View is a command.
  await page.keyboard.press("ControlOrMeta+K");
  await page.getByTestId("palette-input").fill("Open View");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("view-screen")).toBeVisible();

  await page.getByTestId("view-delete").click();
  await expect(page.getByTestId("view-delete")).toHaveText("Delete this View?");
  await page.getByTestId("view-delete").click();
  await expect(page.getByTestId("view-screen")).toHaveCount(0);
  await page.getByTestId("home").click();
  await expect(page.getByTestId("overview-views")).toHaveCount(0);
});

test("a list in the front matter is shown, and is not offered for editing", async ({ page }) => {
  await page.getByTestId("new-view").click();
  await page.getByTestId("view-query").fill("path:Methods");
  await expect(rows(page)).toHaveCount(1);
  await page.getByTestId("view-add-column").click();
  await page.getByRole("menuitem", { name: "Aliases", exact: true }).click();
  const cell = row(page, "Methods").locator('[data-key="aliases"]');
  await expect(cell).toHaveText("methodology, interviews");
  await expect(cell.locator("button")).toHaveCount(0);
});
