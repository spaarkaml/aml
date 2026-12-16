import { expect, type Page, test } from "@playwright/test";

/**
 * WP-5.12 A: the Whiteboard as the Desk's first lens, one selection with it, capture in every
 * lens, and what the Context panel says of an idea, a link and a frame.
 */

const mod = process.platform === "darwin" ? "Meta" : "Control";
const PROJECT = "The Salt Road";
const ARRIVAL = `${PROJECT}/part one/01 Arrival.md`;
const ARRIVAL_REL = "part one/01 Arrival.md";
const FILE = (name: string) => `${PROJECT}/whiteboards/${name}.svg`;

type MockFiles = Map<string, { text: string; mtime: number }>;

async function files(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries(
      [...(window as unknown as { __amlMockWhiteboards: MockFiles }).__amlMockWhiteboards].map(
        ([path, file]) => [path, file.text],
      ),
    ),
  );
}

const fileOf = async (page: Page, name: string) => (await files(page))[FILE(name)] ?? "";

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

/** The model lines of a saved Whiteboard that start with `record`, XML unescaped. */
function lines(svg: string, record: string): string[] {
  const start = svg.indexOf(">", svg.indexOf('<metadata id="aml-diagram"')) + 1;
  return svg
    .slice(start, svg.indexOf("</metadata>"))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .split("\n")
    .filter((line) => line.startsWith(record));
}

const textsOf = (svg: string) => lines(svg, "node").map((n) => /text="([^"]*)"/.exec(n)?.[1] ?? "");

async function cardAt(page: Page, id: string) {
  const box = await page.evaluate(
    (n) =>
      (
        window as unknown as {
          __amlWhiteboardAt?: (id: string) => { x: number; y: number; w: number; h: number } | null;
        }
      ).__amlWhiteboardAt?.(n) ?? null,
    id,
  );
  if (!box) throw new Error(`no card ${id}`);
  return box;
}

const layout = (page: Page) => page.getByTestId("layout-toggle");
const lensOf = (page: Page) => page.getByTestId("project-screen");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
  await page.getByTestId(`overview-project-${PROJECT}`).click();
  await expect(layout(page)).toHaveText("Desk");
});

/** Makes the Whiteboard "Ideas" with one capture, and leaves the field. */
async function firstIdea(page: Page, text = "The first thought") {
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Ideas");
  await expect.poll(() => fileOf(page, "Ideas")).toContain(text);
}

test("the Whiteboard is the first lens, and a Project with none is a clear canvas and the field", async ({
  page,
}) => {
  await expect(lensOf(page)).toHaveAttribute("data-desk-lens", "whiteboard");
  await expect(page.getByTestId("lens-control").getByRole("button").first()).toHaveText(
    "Whiteboard",
  );
  await expect(page.getByTestId("whiteboard-empty")).toBeVisible();
  // The empty state is the field: it has the keys, and nothing was made to get here.
  await expect(page.getByTestId("capture-field")).toBeFocused();
  expect(await files(page)).toEqual({});

  // ⌘1 is the Whiteboard, ⌘2 the Corkboard.
  await page.keyboard.press(`${mod}+2`);
  await expect(lensOf(page)).toHaveAttribute("data-desk-lens", "corkboard");
  await page.keyboard.press(`${mod}+1`);
  await expect(lensOf(page)).toHaveAttribute("data-desk-lens", "whiteboard");
});

test("with nothing selected: type, Return, type, Tab, type, Return makes three ideas, the third linked from the second", async ({
  page,
}) => {
  // No mouse, no Save: the field has the keys on a Project with no Whiteboard.
  await page.keyboard.type("Mara finds the letter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("She burns it");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Tomas sees the smoke");
  await page.keyboard.press("Enter");

  // The Whiteboard made by the first is called Ideas, and is the one showing.
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Ideas");
  await expect.poll(async () => lines(await fileOf(page, "Ideas"), "node").length).toBe(3);
  const saved = await fileOf(page, "Ideas");
  expect(textsOf(saved)).toEqual(["Mara finds the letter", "She burns it", "Tomas sees the smoke"]);
  expect(lines(saved, "edge")).toHaveLength(1);
  expect(lines(saved, "edge")[0]).toContain("from=n2 to=n3");
  // Under the first, and the third beside the second.
  const [one, two, three] = [
    await cardAt(page, "n1"),
    await cardAt(page, "n2"),
    await cardAt(page, "n3"),
  ];
  expect(two.y).toBeGreaterThan(one.y + one.h);
  expect(three.x).toBeGreaterThan(two.x + two.w);
  // The field is still the one with the keys, and the last idea is selected.
  await expect(page.getByTestId("capture-field")).toBeFocused();
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "idea");
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Saved");
});

test("from the Corkboard the same field adds to the same Whiteboard, and says where", async ({
  page,
}) => {
  await firstIdea(page);
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();
  await page.getByTestId("capture-field").fill("Said from the Corkboard");
  await page.getByTestId("capture-field").press("Enter");
  await expect(page.getByTestId("capture-note")).toContainText("Added to the Whiteboard “Ideas”");
  await expect.poll(async () => lines(await fileOf(page, "Ideas"), "node").length).toBe(2);
  expect(textsOf(await fileOf(page, "Ideas"))).toContain("Said from the Corkboard");
  // Still on the Corkboard: it did not take you anywhere, and it made no second Whiteboard.
  await expect(page.getByTestId("corkboard")).toBeVisible();
  expect(Object.keys(await files(page))).toEqual([FILE("Ideas")]);

  // Show is the way to it, with the new idea selected.
  await page.getByTestId("capture-show").click();
  await expect(lensOf(page)).toHaveAttribute("data-desk-lens", "whiteboard");
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "idea");
  await expect(page.getByTestId("idea-text")).toHaveValue("Said from the Corkboard");
});

test("the first letter typed with nothing selected is the first letter in the field", async ({
  page,
}) => {
  await firstIdea(page);
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("corkboard")).toBeVisible();
  // The idea just captured is still selected; nothing is when Escape has let go of it, and
  // no field has the focus: the lens button the click left it on.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("desk-context")).toHaveAttribute("data-subject", "nothing");
  await expect(page.getByTestId("capture-field")).not.toBeFocused();
  await page.keyboard.type("Zed was here");
  await expect(page.getByTestId("capture-field")).toHaveValue("Zed was here");
  await expect(page.getByTestId("capture-field")).toBeFocused();
  // Escape backs out of what is typed, then out of the field.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("capture-field")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("capture-field")).not.toBeFocused();
});

test("with something selected a letter is not capture, and the command focuses the field", async ({
  page,
}) => {
  await firstIdea(page);
  await page.getByTestId("project-tab-corkboard").click();
  await page.getByTestId(`binder-${ARRIVAL_REL}`).click();
  await page.keyboard.type("x");
  await expect(page.getByTestId("capture-field")).toHaveValue("");
  // The command is rebindable like the rest; its key goes to the field wherever the keys are.
  await page.keyboard.press(`${mod}+Shift+n`);
  await expect(page.getByTestId("capture-field")).toBeFocused();
  // ⌘N is still New Note.
  await page.getByTestId("capture-field").blur();
  await page.keyboard.press(`${mod}+n`);
  await expect(layout(page)).toHaveText("Page");
});

test("changing lens straight after capturing still saves", async ({ page }) => {
  await firstIdea(page);
  await page.getByTestId("capture-field").fill("Gone in a moment");
  await page.getByTestId("capture-field").press("Enter");
  // No waiting for the pause: the lens changes at once, and what was captured is on disk then.
  await page.getByTestId("project-tab-threads").click();
  await expect
    .poll(async () => textsOf(await fileOf(page, "Ideas")), { timeout: 500 })
    .toContain("Gone in a moment");

  // The same for leaving the Desk for the Page.
  await page.getByTestId("capture-field").fill("Gone to the Page");
  await page.getByTestId("capture-field").press("Enter");
  await page.keyboard.press(`${mod}+Shift+l`);
  await expect(layout(page)).toHaveText("Page");
  await expect
    .poll(async () => textsOf(await fileOf(page, "Ideas")), { timeout: 500 })
    .toContain("Gone to the Page");
});

test("capture from another lens after the last Whiteboard was deleted makes Ideas again", async ({
  page,
}) => {
  await firstIdea(page);
  await page.getByTestId("project-tab-corkboard").click();
  await page.getByTestId("project-tab-whiteboard").click();
  // Move it to the Trash from the path bar.
  await page.getByTestId("whiteboard-name").click();
  await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
  await page.getByTestId("whiteboard-trash").click();
  await expect.poll(async () => Object.keys(await files(page))).toEqual([]);
  await expect(page.getByTestId("whiteboard-empty")).toBeVisible();

  await page.getByTestId("project-tab-corkboard").click();
  await page.getByTestId("capture-field").fill("After the Trash");
  await page.getByTestId("capture-field").press("Enter");
  await expect(page.getByTestId("capture-note")).toContainText("Added to the Whiteboard “Ideas”");
  await expect.poll(() => fileOf(page, "Ideas")).toContain("After the Trash");
  expect(textsOf(await fileOf(page, "Ideas"))).toEqual(["After the Trash"]);
});

test("a Note's card selected on the Whiteboard is selected on the Corkboard and in the Binder, and back", async ({
  page,
}) => {
  await firstIdea(page);
  // Place the Note by the Binder's own drag.
  const stage = page.getByTestId("whiteboard-stage");
  await page
    .getByTestId(`binder-${ARRIVAL_REL}`)
    .dragTo(stage, { targetPosition: { x: 300, y: 200 } });
  await expect.poll(() => fileOf(page, "Ideas")).toContain(`ref="${ARRIVAL_REL}"`);
  await expect(layout(page)).toHaveText("Desk");

  // Clicking the card selects the Note everywhere and opens nothing.
  const placed = lines(await fileOf(page, "Ideas"), "node").findIndex((n) => n.includes("ref="));
  const card = await cardAt(page, `n${placed + 1}`);
  await page.mouse.click(card.x + card.w / 2, card.y + card.h / 2);
  await expect(page.getByTestId(`binder-${ARRIVAL_REL}`)).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId("note-body")).toHaveAttribute("data-path", ARRIVAL);
  await expect(layout(page)).toHaveText("Desk");
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId(`card-${ARRIVAL_REL}`)).toHaveAttribute("data-selected", "");

  // And the other way: select another in the Binder, then the first again from the Corkboard.
  await page.getByTestId(`binder-part one/02 The road.md`).click();
  await page.getByTestId("project-tab-whiteboard").click();
  await expect(page.getByTestId("place-here")).toBeVisible();
  await page.getByTestId(`binder-${ARRIVAL_REL}`).click();
  await expect(page.getByTestId("whiteboard-open-note")).toBeVisible();
  await expect(page.getByTestId("place-here")).toHaveCount(0);
  // A tab was opened by none of it.
  await expect(layout(page)).toHaveText("Desk");

  // A Note with no card here is offered one: Place it here.
  await page.getByTestId(`binder-part one/02 The road.md`).click();
  await page.getByTestId("place-here-button").click();
  await expect.poll(() => fileOf(page, "Ideas")).toContain('ref="part one/02 The road.md"');
  await expect(page.getByTestId("place-here")).toHaveCount(0);
  await expect(page.getByTestId("whiteboard-open-note")).toBeVisible();
});

test("an idea in the Context panel: what it says, its tone, what it is linked to, Make a Note", async ({
  page,
}) => {
  await page.keyboard.type("The ferry");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Aftermath");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Smoke on the water");
  await page.keyboard.press("Enter");
  await expect.poll(async () => lines(await fileOf(page, "Ideas"), "node").length).toBe(3);

  // The last idea is selected: the panel is about it.
  const body = page.getByTestId("board-body");
  await expect(body).toHaveAttribute("data-subject", "idea");
  await expect(page.getByTestId("idea-text")).toHaveValue("Smoke on the water");
  // It is linked from "Aftermath", and that selects.
  await expect(page.getByTestId("idea-links")).toContainText("Aftermath");
  await page.getByTestId("idea-links").getByRole("button").click();
  await expect(page.getByTestId("idea-text")).toHaveValue("Aftermath");

  // Editing what it says is the Whiteboard's own write: saved, one undo.
  await page.getByTestId("idea-text").fill("Aftermath, later");
  await page.getByTestId("idea-text").blur();
  await expect.poll(() => fileOf(page, "Ideas")).toContain("Aftermath, later");
  await body.getByRole("button", { name: "blue" }).click();
  await expect.poll(() => fileOf(page, "Ideas")).toContain("tone=blue");

  // Make a Note: the idea is named and put where it was asked.
  await page.getByTestId("idea-text").fill("The ferry\nIt leaves without her.");
  await page.getByTestId("idea-text").blur();
  const first = await cardAt(page, "n1");
  await page.mouse.click(first.x + first.w / 2, first.y + first.h / 2);
  await expect(page.getByTestId("idea-text")).toHaveValue("The ferry");
  await page.getByTestId("idea-destination").selectOption({ label: "A document in part two" });
  await page.getByTestId("idea-make-note").click();
  await expect
    .poll(async () => Object.keys(await mockNotes(page)))
    .toContain(`${PROJECT}/part two/The ferry.md`);
  await expect.poll(() => fileOf(page, "Ideas")).toContain('ref="part two/The ferry.md"');
  // Its card is that Note's, and the panel is about the Note now.
  await expect(page.getByTestId("note-body")).toHaveAttribute(
    "data-path",
    `${PROJECT}/part two/The ferry.md`,
  );
  await expect(layout(page)).toHaveText("Desk");
});

test("a link and a frame in the Context panel", async ({ page }) => {
  await page.keyboard.type("Cause");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Effect");
  await page.keyboard.press("Enter");
  await expect.poll(async () => lines(await fileOf(page, "Ideas"), "edge").length).toBe(1);

  // The link, by its middle: where two cards beside each other are joined.
  const [a, b] = [await cardAt(page, "n1"), await cardAt(page, "n2")];
  await page.mouse.click((a.x + a.w + b.x) / 2, a.y + a.h / 2);
  const body = page.getByTestId("board-body");
  await expect(body).toHaveAttribute("data-subject", "link");
  await page.getByTestId("link-label").fill("because");
  await page.getByTestId("link-label").blur();
  await expect.poll(() => fileOf(page, "Ideas")).toContain("because");
  await page.getByTestId("link-reverse").click();
  await expect
    .poll(async () => lines(await fileOf(page, "Ideas"), "edge")[0])
    .toContain("from=n2 to=n1");
  await page.getByTestId("link-remove").click();
  await expect.poll(async () => lines(await fileOf(page, "Ideas"), "edge").length).toBe(0);

  // A frame: its name and tone.
  await page.getByTestId("whiteboard-frame").click();
  await expect(body).toHaveAttribute("data-subject", "frame");
  await page.getByTestId("frame-name").fill("Act one");
  await page.getByTestId("frame-name").blur();
  await expect.poll(() => fileOf(page, "Ideas")).toContain("Act one");
});

test("Open Whiteboard and New Whiteboard go to the Desk at that lens from the Page", async ({
  page,
}) => {
  await firstIdea(page);
  await page.getByTestId("project-tab-corkboard").click();
  await page.keyboard.press(`${mod}+Shift+l`);
  await expect(layout(page)).toHaveText("Page");

  await page.keyboard.press(`${mod}+k`);
  await page.getByTestId("palette-input").fill("Open Whiteboard: Ideas");
  await page.keyboard.press("Enter");
  await expect(layout(page)).toHaveText("Desk");
  await expect(lensOf(page)).toHaveAttribute("data-desk-lens", "whiteboard");
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Ideas");
  await expect(page.getByTestId("whiteboard-stage")).toContainText("The first thought");

  await page.keyboard.press(`${mod}+Shift+l`);
  await page.keyboard.press(`${mod}+k`);
  await page.getByTestId("palette-input").fill("New Whiteboard");
  await page.keyboard.press("Enter");
  await expect(layout(page)).toHaveText("Desk");
  await expect(page.getByTestId("whiteboard-name-field")).toBeFocused();
});
