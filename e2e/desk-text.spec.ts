import { expect, type Page, test } from "@playwright/test";
import { LINE_END } from "./helpers";

/**
 * WP-5.12 piece B: the Note's text in the Desk's Context panel. There is one editor; it is
 * mounted compact in the panel on the Desk and in the centre on the Page, and it keeps its
 * undo history and its caret when it moves.
 */

const mod = process.platform === "darwin" ? "Meta" : "Control";
const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;
const ROAD = `${PROJECT}/part one/02 The road.md`;
const ROAD_REL = "part one/02 The road.md";
const ARRIVAL_REL = "part one/01 Arrival.md";
const ROAD_LINE = "Three days east, and the water ran out on the second.";

type EditorProbe = {
  state: {
    doc: { textContent: string };
    selection: {
      head: number;
      $head: { parentOffset: number; parent: { textContent: string; content: { size: number } } };
    };
  };
  view: { hasFocus: () => boolean };
};

const probe = <T>(page: Page, read: (e: EditorProbe) => T): Promise<T | null> =>
  page.evaluate(
    ([source]) => {
      const e = (window as unknown as { __amlEditor?: EditorProbe }).__amlEditor;
      // biome-ignore lint/security/noGlobalEval: the read is this test's own source
      return e ? (0, eval)(`(${source})`)(e) : null;
    },
    [read.toString()],
  );

const layout = (page: Page) => page.getByTestId("layout-toggle");
const prose = (page: Page) => page.locator(".ProseMirror");

/** A card's title, which is what a click on a card means (its synopsis field is a field). */
const title = (page: Page, rel: string) =>
  page
    .getByTestId(`card-${rel}`)
    .getByRole("button", { name: (rel.split("/").pop() ?? "").replace(/\.md$/, ""), exact: true });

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

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(layout(page)).toHaveText("Desk");
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();
});

/** Selects a card and waits until its text is in the panel. */
async function select(page: Page, rel: string, expected: string) {
  await title(page, rel).click();
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText(expected);
}

/** Puts the caret at the end of the panel's paragraph, and waits for the editor to take it. */
async function caretAtEndOfText(page: Page) {
  const p = page.getByTestId("context-text").locator("p").first();
  await p.click();
  await page.keyboard.press(LINE_END);
  await expect
    .poll(() =>
      probe(page, (e) => {
        const { $head } = e.state.selection;
        return $head.parentOffset === $head.parent.content.size;
      }),
    )
    .toBe(true);
}

test("the Note's text is in the Context panel, and there is one editor wherever it is", async ({
  page,
}) => {
  // Nothing selected: nobody to show, and no editor in the document at all.
  await expect(prose(page)).toHaveCount(0);

  await select(page, ROAD_REL, ROAD_LINE);
  await expect(prose(page)).toHaveCount(1);
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toBeVisible();
  // Compact: the panel's width, not a page.
  const box = await page.getByTestId("context-text").boundingBox();
  const panel = await page.getByTestId("panel-right").boundingBox();
  expect(box && panel && box.width <= panel.width).toBe(true);

  // On the Page it is the same single editor, in the centre.
  await page.keyboard.press(`${mod}+Enter`);
  await expect(layout(page)).toHaveText("Page");
  await expect(prose(page)).toHaveCount(1);
  await expect(page.getByTestId("editor-slot-page").locator(".ProseMirror")).toBeVisible();
  await expect(page.getByTestId("editor-slot-compact")).toHaveCount(0);

  // And back: still one, in the panel.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toBeVisible();
  await expect(prose(page)).toHaveCount(1);

  // With the Context panel put away there is nowhere to show it, and still never two.
  await page.keyboard.press(`${mod}+Shift+I`);
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
  await expect(prose(page)).toHaveCount(0);
});

test("a sentence typed in the panel and one typed on the Page are one history, and the caret is carried", async ({
  page,
}) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await caretAtEndOfText(page);
  await page.keyboard.type(" Panel sentence.");
  await expect(page.getByTestId("context-text")).toContainText("Panel sentence.");

  await page.keyboard.press(`${mod}+Enter`);
  await expect(layout(page)).toHaveText("Page");
  // The caret is where the panel left it, and the Page has the keyboard.
  await expect(page.getByTestId("editor-slot-page").locator(".ProseMirror")).toBeFocused();
  expect(
    await probe(page, (e) =>
      e.state.selection.$head.parent.textContent.endsWith("Panel sentence."),
    ),
  ).toBe(true);
  expect(
    await probe(page, (e) => {
      const { $head } = e.state.selection;
      return $head.parentOffset === $head.parent.content.size;
    }),
  ).toBe(true);

  await page.keyboard.type(" Page sentence.");
  await expect(prose(page)).toContainText("Panel sentence. Page sentence.");

  // Both are in the one stack: undoing takes the Page's, then the panel's.
  for (let i = 0; i < 8; i++) {
    const text = await probe(page, (e) => e.state.doc.textContent);
    if (!text?.includes("sentence.")) break;
    await page.keyboard.press(`${mod}+z`);
  }
  await expect(prose(page)).not.toContainText("sentence.");
  await expect(prose(page)).toContainText(ROAD_LINE);
});

test("undo history is kept going Page, Desk, Page on the same note", async ({ page }) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await page.keyboard.press(`${mod}+Enter`);
  await expect(layout(page)).toHaveText("Page");
  const editor = page.getByTestId("editor-slot-page").locator(".ProseMirror");
  await expect(editor).toBeFocused();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type(" Alpha.");
  await expect(editor).toContainText("Alpha.");

  // To the Desk and back again, without touching the text.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText("Alpha.");
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await expect(editor).toBeFocused();
  await expect(editor).toContainText("Alpha.");

  // The history survived both moves: one undo takes it back out.
  await page.keyboard.press(`${mod}+z`);
  await expect(editor).not.toContainText("Alpha.");
  await expect(editor).toContainText(ROAD_LINE);
});

test("Escape leaves the text, then closes Peek, then lets go of the selection", async ({
  page,
}) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await page.keyboard.press("Escape"); // nothing in the text yet: lets go of the card's focus
  await title(page, ROAD_REL).click();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await page.getByTestId("context-text").locator("p").first().click();
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toBeFocused();

  // 1: out of the text. Peek and the selection stay.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).not.toBeFocused();
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);

  // 2: Peek closes. The selection stays.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "false");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);

  // 3: the selection goes.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");
  await expect(prose(page)).toHaveCount(0);
});

test("typing in the panel and at once selecting another card saves the first note", async ({
  page,
}) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await caretAtEndOfText(page);
  await page.keyboard.type(" Straight away.");
  await expect(page.getByTestId("context-text")).toContainText("Straight away.");
  // Before the one-second autosave could have run.
  await title(page, ARRIVAL_REL).click();
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);
  await expect.poll(async () => (await mockNotes(page))[ROAD]).toContain("Straight away.");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText("Arrival");
  // And it did not become a conflict, or a tab.
  await expect(page.getByTestId("desk-conflict")).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("arrowing across cards never moves the keyboard into the text", async ({ page }) => {
  await select(page, ARRIVAL_REL, "flats went on");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText(
    "Three days east",
  );
  expect(await probe(page, (e) => e.view.hasFocus())).toBe(false);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);
  expect(await probe(page, (e) => e.view.hasFocus())).toBe(false);
  expect(
    await page.evaluate(() => (document.activeElement as HTMLElement)?.isContentEditable),
  ).toBe(false);
});

test("Peek is Space on the selection: the panel widens to 560 and the facts fold away", async ({
  page,
}) => {
  await select(page, ROAD_REL, ROAD_LINE);
  // Put the keyboard back on the page (the card's title was clicked) and press Space.
  await expect(page.getByTestId("context-properties")).toBeVisible();
  const before = (await page.getByTestId("panel-right").boundingBox())?.width ?? 0;
  await page.keyboard.press("Space");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await expect
    .poll(async () => (await page.getByTestId("panel-right").boundingBox())?.width)
    .toBe(560);
  expect(before).toBeLessThan(560);
  await expect(page.getByTestId("context-properties")).toHaveCount(0);
  await expect(page.getByTestId("project-context-synopsis")).toHaveCount(0);
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toBeVisible();
  // The centre did not move under it.
  await expect(page.getByTestId("corkboard")).toBeVisible();

  await page.keyboard.press("Space");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "false");
  await expect(page.getByTestId("context-properties")).toBeVisible();
});

test("Space is not Peek's while a field, the text or a button has the keyboard", async ({
  page,
}) => {
  await select(page, ROAD_REL, ROAD_LINE);
  const panel = page.getByTestId("panel-right");

  // A field: the space is typed.
  await page.getByTestId("project-context-synopsis").click();
  await page.keyboard.type("a b");
  await expect(page.getByTestId("project-context-synopsis")).toHaveValue("a b");
  await expect(panel).toHaveAttribute("data-peek", "false");

  // The text: the space is typed.
  await page.getByTestId("context-text").locator("p").first().click();
  await page.keyboard.type(" x y");
  await expect(panel).toHaveAttribute("data-peek", "false");
  await expect(page.getByTestId("context-text")).toContainText("x y");

  // A button that is not a card: it is pressed, and Peek stays shut.
  await page.getByTestId("desk-open").focus();
  await page.keyboard.press("Space");
  await expect(layout(page)).toHaveText("Page");
});

test("Focus and Typewriter belong to the Page: the compact editor is plain", async ({ page }) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await page.keyboard.press(`${mod}+Enter`);
  await expect(layout(page)).toHaveText("Page");
  const editor = page.getByTestId("editor-slot-page");
  await expect(editor.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.press(`${mod}+Alt+d`);
  await expect(page.getByTestId("focus-chip")).toBeVisible();
  // The heading is dimmed with the caret in the paragraph below it.
  await page.keyboard.press(`${mod}+End`);
  await expect(editor.locator(".aml-dim")).not.toHaveCount(0);

  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toBeVisible();
  await expect(page.getByTestId("context-text").locator(".aml-dim")).toHaveCount(0);

  // The Page has its mode back.
  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(layout(page)).toHaveText("Page");
  await expect(page.getByTestId("editor-slot-page").locator(".aml-dim")).not.toHaveCount(0);
});

test("the editor's menus work in the narrow panel", async ({ page }) => {
  await select(page, ROAD_REL, ROAD_LINE);
  const p = page.getByTestId("context-text").locator("p").first();
  await p.click();
  await page.keyboard.press(`${mod}+a`);
  // The bubble menu, inside the panel's width.
  await expect(page.getByTestId("selection-toolbar")).toBeVisible();
  const bubble = await page.getByTestId("selection-toolbar").boundingBox();
  const viewport = page.viewportSize();
  expect(bubble && viewport && bubble.x >= 0 && bubble.x + bubble.width <= viewport.width).toBe(
    true,
  );
  // The right-click menu.
  await p.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  // The slash menu.
  await p.click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(page.getByTestId("slash-menu")).toBeVisible();
});

test("arrows move the selection while Peek is open and the caret is not in the text", async ({
  page,
}) => {
  await select(page, ARRIVAL_REL, "flats went on");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ROAD);
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText(
    "Three days east",
  );
  expect(await probe(page, (e) => e.view.hasFocus())).toBe(false);

  // Peek is over when what is selected is no longer one Note.
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "several");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "false");
});

test("Space opens a Context panel that was put away, onto the selection", async ({ page }) => {
  await select(page, ROAD_REL, ROAD_LINE);
  await page.keyboard.press(`${mod}+Shift+I`);
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
  await page.getByTestId("desk").click({ position: { x: 5, y: 5 } });
  await title(page, ROAD_REL).click();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-peek", "true");
  await expect(page.getByTestId("context-text").locator(".ProseMirror")).toContainText(
    "Three days east",
  );
});
