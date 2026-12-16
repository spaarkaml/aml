import { expect, type Page, test } from "@playwright/test";

const mod = process.platform === "darwin" ? "Meta" : "Control";
const FILE = (name: string) => `The Salt Road/whiteboards/${name}.svg`;

type MockFiles = Map<string, { text: string; mtime: number }>;

/** What the mock has "on disk" for each Whiteboard: the whole `.svg`, by Folio path. */
async function files(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries(
      [...(window as unknown as { __amlMockWhiteboards: MockFiles }).__amlMockWhiteboards].map(
        ([path, file]) => [path, file.text],
      ),
    ),
  );
}

async function fileOf(page: Page, name: string): Promise<string> {
  return (await files(page))[FILE(name)] ?? "";
}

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

/** Where a card is on screen: the stage is one SVG, so the suite has to ask. */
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

/** A new Whiteboard in The Salt Road, named in place from the Binder's own button. */
async function newWhiteboard(page: Page, name: string) {
  await page.getByTestId("open-whiteboards").click();
  await page.getByRole("menuitem", { name: "New Whiteboard…" }).click();
  await page.getByTestId("whiteboard-name-field").fill(name);
  await page.getByTestId("whiteboard-name-field").press("Enter");
  await expect(page.getByTestId("whiteboard-name")).toHaveText(name);
  await expect(page.getByTestId("whiteboard-panel")).toBeFocused();
}

/**
 * An idea made on the canvas itself, by a double-click `dx`, `dy` from the middle, and left
 * with Escape. (Typing with nothing selected is capture's now, and has its own spec.)
 */
async function ideaOnCanvas(page: Page, text: string, dx = 0, dy = 0) {
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 2 + dx, stage.y + stage.height / 2 + dy);
  await expect(page.getByTestId("diagram-label")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Writing");
  await page.getByTestId("overview-project-The Salt Road").click();
  await expect(page.getByTestId("binder")).toBeVisible();
});

test("a new Whiteboard is named in place and has no file until it has an idea", async ({
  page,
}) => {
  // From the palette, for the Project you are in.
  await page.keyboard.press(`${mod}+k`);
  await page.getByTestId("palette-input").fill("New Whiteboard");
  await page.keyboard.press("Enter");
  // The Desk at the Whiteboard lens, asking for the name where the name goes.
  await expect(page.getByTestId("project-screen")).toHaveAttribute("data-desk-lens", "whiteboard");
  const field = page.getByTestId("whiteboard-name-field");
  await expect(field).toBeFocused();
  await field.fill("Act two: what if?");
  await field.press("Enter");

  // An empty canvas with the name it was given, made safe to be a file's on both systems.
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Act two what if");
  await expect(page.getByTestId("whiteboard-stage")).toBeVisible();
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Nothing on it yet");
  expect(await files(page)).toEqual({});

  // An idea opened and left empty is not an idea, and still nothing is written.
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await expect(page.getByTestId("diagram-label")).toBeFocused();
  await page.waitForTimeout(1200);
  expect(await files(page)).toEqual({});
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Nothing on it yet");

  // The first idea makes the file, a moment later, with no Save pressed.
  await page.mouse.dblclick(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.keyboard.type("What if she never leaves?");
  await page.keyboard.press("Escape");
  await expect.poll(() => fileOf(page, "Act two what if")).toContain("What if she never leaves?");
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Saved");
  const saved = await fileOf(page, "Act two what if");
  expect(lines(saved, "board")).toEqual(["board 1"]);
  expect(lines(saved, "node")).toHaveLength(1);

  // It is in the Project's folder and not in the book: no part of that name in the Binder.
  await expect(page.getByTestId("binder-rows")).not.toContainText("whiteboards");

  // Escape lets go of the idea, and that is all it does: the Whiteboard is the Desk's lens,
  // not a screen to be dismissed. From another lens the palette brings it back by name.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whiteboard-bar")).toHaveCount(0);
  await expect(page.getByTestId("whiteboard-screen")).toBeVisible();
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
  await page.keyboard.press(`${mod}+k`);
  await page.getByTestId("palette-input").fill("Open Whiteboard: Act two");
  await page.keyboard.press("Enter");
  // (An idea's words are set a line at a time, as the saved picture has them.)
  await expect(page.getByTestId("whiteboard-stage")).toContainText("What if she never");
  await expect(page.getByTestId("whiteboard-state")).toHaveText("Saved");
});

test("on the canvas: Return, Tab and the arrows go from card to card", async ({ page }) => {
  await newWhiteboard(page, "Keys");
  // On the canvas itself the chain is the stage's own: the first idea is made by a double-click
  // (typing with nothing selected is capture's, and `capture.spec.ts` has that chain), and
  // from then on Return and Tab go from card to card.
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 4, stage.y + stage.height / 4);
  await page.keyboard.type("Mara finds the letter");
  await expect(page.getByTestId("diagram-label")).toHaveValue("Mara finds the letter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("diagram-label")).toHaveValue("");
  await page.keyboard.type("She burns it");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("diagram-label")).toHaveValue("");
  await page.keyboard.type("Tomas sees the smoke");
  // Return on an idea with nothing in it ends the run.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);

  await expect.poll(async () => lines(await fileOf(page, "Keys"), "node").length).toBe(3);
  const saved = await fileOf(page, "Keys");
  const nodes = lines(saved, "node");
  expect(nodes.every((n) => n.includes("kind=idea") && n.includes("tone=yellow"))).toBe(true);
  expect(nodes.map((n) => /text="([^"]*)"/.exec(n)?.[1])).toEqual([
    "Mara finds the letter",
    "She burns it",
    "Tomas sees the smoke",
  ]);
  expect(lines(saved, "edge")).toHaveLength(1);
  expect(lines(saved, "edge")[0]).toContain("from=n2 to=n3");

  // The second is under the first, and the third to the right of the second.
  const [one, two, three] = [
    await cardAt(page, "n1"),
    await cardAt(page, "n2"),
    await cardAt(page, "n3"),
  ];
  expect(two.x).toBeCloseTo(one.x, 0);
  expect(two.y).toBeGreaterThan(one.y + one.h);
  expect(three.x).toBeGreaterThan(two.x + two.w);
  expect(three.y).toBeCloseTo(two.y, 0);

  // One ⌘Z takes back a whole idea — the making and the typing — and its link with it.
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(async () => lines(await fileOf(page, "Keys"), "node").length).toBe(2);
  expect(lines(await fileOf(page, "Keys"), "edge")).toHaveLength(0);
  await page.keyboard.press(`${mod}+Shift+z`);
  await expect.poll(async () => lines(await fileOf(page, "Keys"), "edge").length).toBe(1);

  // Arrows walk from card to card; Return opens the one arrived at.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("diagram-label")).toHaveValue("Mara finds the letter");
  await page.keyboard.press("Escape");
  // ⌥ with an arrow nudges instead.
  const before = await cardAt(page, "n1");
  await page.keyboard.press("Alt+ArrowRight");
  await page.keyboard.press("Alt+ArrowRight");
  const after = await cardAt(page, "n1");
  expect(after.x - before.x).toBeCloseTo(8 * (before.w / 168), 0);
  expect(after.y).toBeCloseTo(before.y, 0);
});

test("a document on a Whiteboard says what the Note says, and keeps its card through a rename", async ({
  page,
}) => {
  await newWhiteboard(page, "Plot");
  await page.getByTestId("whiteboard-place-note").click();
  await page.getByTestId("whiteboard-picker-field").fill("arrival");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whiteboard-picker")).toHaveCount(0);

  // Its title, synopsis and status, read from the Note.
  const stage = page.getByTestId("whiteboard-stage");
  await expect(stage).toContainText("01 Arrival");
  await expect(stage).toContainText("She reaches the salt");
  await expect(stage).toContainText("drafting");

  // The saved picture says the same with no AML to ask: the model, and the drawn text.
  await expect.poll(() => fileOf(page, "Plot")).toContain('ref="part one/01 Arrival.md"');
  let saved = await fileOf(page, "Plot");
  const card = lines(saved, "node")[0] ?? "";
  expect(card).toContain('text="01 Arrival"');
  expect(card).toContain('sub="She reaches the salt flats at dusk."');
  expect(card).toContain('meta="drafting"');
  expect(saved).toContain(">01 Arrival</tspan>");
  expect(saved).toContain(">drafting</tspan>");

  // A change to the Note is a change to its card: the synopsis, typed on the Corkboard.
  await page.getByTestId("project-tab-corkboard").click();
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
  const synopsis = page.getByTestId("synopsis-part one/01 Arrival.md");
  await synopsis.fill("She arrives after dark.");
  await synopsis.blur();
  await expect
    .poll(async () => (await mockNotes(page))["The Salt Road/part one/01 Arrival.md"])
    .toContain("synopsis: She arrives after dark.");
  await page.getByTestId("open-whiteboards").click();
  await page.getByRole("menuitem", { name: "Plot" }).click();
  await expect(stage).toContainText("She arrives after dark.");
  await expect.poll(() => fileOf(page, "Plot")).toContain('sub="She arrives after dark."');

  // Renamed in the Binder with the Whiteboard open: the card is still that Note's card.
  await page.getByTestId("binder-part one/01 Arrival.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("binder-rename").fill("01 Landfall");
  await page.getByTestId("binder-rename").press("Enter");
  await expect(page.getByTestId("binder-part one/01 Landfall.md")).toBeVisible();
  await expect(stage).toContainText("01 Landfall");
  await expect.poll(() => fileOf(page, "Plot")).toContain('text="01 Landfall"');
  saved = await fileOf(page, "Plot");
  expect(lines(saved, "node")[0]).toContain('ref="part one/01 Landfall.md"');
  expect(lines(saved, "node")).toHaveLength(1);
  await expect(stage.locator("[data-missing]")).toHaveCount(0);

  // The Note goes to the Trash: its card says so, keeps what it last said, and nothing breaks.
  await page.getByTestId("binder-part one/01 Landfall.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
  await expect(page.getByTestId("binder-part one/01 Landfall.md")).toHaveCount(0);
  await expect(stage.locator("[data-missing]")).toHaveCount(1);
  await expect(stage).toContainText("01 Landfall");
  const where = await cardAt(page, "n1");
  await page.mouse.click(where.x + where.w / 2, where.y + where.h / 2);
  await expect(page.getByTestId("whiteboard-missing")).toBeVisible();
  // The mark is the editor's: the picture on disk is not told that a Note is missing.
  expect(await fileOf(page, "Plot")).not.toContain("Missing");
  await page.keyboard.press("Escape");
  await ideaOnCanvas(page, "Still a Whiteboard", 250, 150);
  await expect.poll(() => fileOf(page, "Plot")).toContain("Still a Whiteboard");
});

test("Make a Note turns an idea into a document where it is asked for, keeping its place and links", async ({
  page,
}) => {
  await newWhiteboard(page, "Loose ends");
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 4, stage.y + stage.height / 4);
  await page.keyboard.type("The ferry");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("It leaves without her.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Aftermath");
  await page.keyboard.press("Escape");
  await expect.poll(async () => lines(await fileOf(page, "Loose ends"), "edge").length).toBe(1);
  const idea = lines(await fileOf(page, "Loose ends"), "node")[0] ?? "";
  const place = /x=(-?\d+) y=(-?\d+)/.exec(idea);

  const first = await cardAt(page, "n1");
  await page.mouse.click(first.x + first.w / 2, first.y + first.h / 2);
  await page.getByTestId("whiteboard-make-note").click();
  await page.getByRole("menuitem", { name: "A document in part two" }).click();

  // The first line is its title and the rest its synopsis, in the Note's own front matter.
  await expect
    .poll(async () => (await mockNotes(page))["The Salt Road/part two/The ferry.md"])
    .toContain("synopsis: It leaves without her.");
  await expect(page.getByTestId("binder-part two/The ferry.md")).toBeVisible();
  // Still on the Whiteboard: making a Note is not a reason to be taken to it.
  await expect(page.getByTestId("whiteboard-stage")).toContainText("The ferry");

  await expect.poll(() => fileOf(page, "Loose ends")).toContain('ref="part two/The ferry.md"');
  let saved = await fileOf(page, "Loose ends");
  const card = lines(saved, "node")[0] ?? "";
  expect(card).toContain("id=n1 kind=card");
  expect(card).toContain(`x=${place?.[1]} y=${place?.[2]}`);
  expect(card).toContain('sub="It leaves without her."');
  expect(lines(saved, "edge")[0]).toContain("from=n1 to=n2");

  // One undo puts the idea back. The Note stays: undo never deletes a file.
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(() => fileOf(page, "Loose ends")).not.toContain("ref=");
  saved = await fileOf(page, "Loose ends");
  expect(lines(saved, "node")[0]).toContain("id=n1 kind=idea");
  expect(lines(saved, "edge")[0]).toContain("from=n1 to=n2");
  expect(Object.keys(await mockNotes(page))).toContain("The Salt Road/part two/The ferry.md");
});

test("a card opens its Note, and Back returns to the Whiteboard where it was", async ({ page }) => {
  await newWhiteboard(page, "Ways in");
  await page.getByTestId("whiteboard-place-note").click();
  await page.getByTestId("whiteboard-pick").filter({ hasText: "03 Salt" }).click();
  await expect(page.getByTestId("whiteboard-pick").filter({ hasText: "03 Salt" })).toContainText(
    "On the Whiteboard",
  );
  await page.keyboard.press("Escape");
  await expect.poll(() => fileOf(page, "Ways in")).toContain('ref="part two/03 Salt.md"');

  const card = await cardAt(page, "n1");
  await page.mouse.dblclick(card.x + card.w / 2, card.y + card.h / 2);
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("03 Salt");
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Salt");

  await page.keyboard.press(`${mod}+[`);
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Ways in");
  await expect(page.getByTestId("whiteboard-stage")).toContainText("03 Salt");

  // Renamed where its name stands; the file follows, and nothing is left under the old name.
  await page.getByTestId("whiteboard-name").click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  await page.getByTestId("whiteboard-rename-field").fill("Doors");
  await page.getByTestId("whiteboard-rename-field").press("Enter");
  await expect(page.getByTestId("whiteboard-name")).toHaveText("Doors");
  await expect.poll(async () => Object.keys(await files(page))).toEqual([FILE("Doors")]);

  // To the Trash, asked once.
  await page.getByTestId("whiteboard-name").click();
  await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
  await expect(page.getByTestId("whiteboard-trash")).toHaveText(
    "Move this Whiteboard to the Trash?",
  );
  await page.getByTestId("whiteboard-trash").click();
  await expect(page.getByTestId("whiteboard-screen")).toHaveCount(0);
  expect(await files(page)).toEqual({});
});

test("a Whiteboard changed somewhere else is never written over without being asked", async ({
  page,
}) => {
  await newWhiteboard(page, "Shared");
  await ideaOnCanvas(page, "Ours", -200, -100);
  await expect.poll(() => fileOf(page, "Shared")).toContain("Ours");

  /** The other machine's write: the same file, different words, a newer mtime. */
  const theirs = (word: string) =>
    page.evaluate(
      ([path, to]) => {
        const map = (window as unknown as { __amlMockWhiteboards: MockFiles }).__amlMockWhiteboards;
        const file = map.get(path as string);
        if (!file) throw new Error("no file");
        map.set(path as string, {
          text: file.text.replace(/Ours|Theirs/g, to as string),
          mtime: file.mtime + 5000,
        });
      },
      [FILE("Shared"), word],
    );

  await theirs("Theirs");
  await ideaOnCanvas(page, "Mine", 200, 100);
  // The write is refused, and said once; nothing on disk has changed.
  await expect(page.getByTestId("whiteboard-stale")).toBeVisible();
  expect(await fileOf(page, "Shared")).toContain("Theirs");
  expect(await fileOf(page, "Shared")).not.toContain("Mine");

  await page.getByTestId("whiteboard-reload").click();
  await expect(page.getByTestId("whiteboard-stale")).toHaveCount(0);
  await expect(page.getByTestId("whiteboard-stage")).toContainText("Theirs");
  await expect(page.getByTestId("whiteboard-stage")).not.toContainText("Mine");

  // The same again, kept this time: ours goes over theirs because we said so.
  await theirs("Ours");
  await ideaOnCanvas(page, "Mine", 200, 100);
  await expect(page.getByTestId("whiteboard-stale")).toBeVisible();
  await page.getByTestId("whiteboard-keep-mine").click();
  await expect(page.getByTestId("whiteboard-stale")).toHaveCount(0);
  await expect.poll(() => fileOf(page, "Shared")).toContain("Mine");
  expect(await fileOf(page, "Shared")).toContain("Theirs");
});

test("dragging from a card's edge draws a link, and onto empty canvas makes a linked idea there", async ({
  page,
}) => {
  await newWhiteboard(page, "Links");
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 3, stage.y + stage.height / 3);
  await page.keyboard.type("Start here");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);

  const one = await cardAt(page, "n1");
  const handle = { x: one.x + one.w, y: one.y + one.h / 2 };
  const target = { x: stage.x + (stage.width * 2) / 3, y: stage.y + (stage.height * 2) / 3 };
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 8 });
  await page.mouse.up();

  // A second idea stands where the link was let go, open for typing, linked from the first.
  await expect(page.getByTestId("diagram-label")).toBeFocused();
  await page.keyboard.type("Then this");
  await page.keyboard.press("Escape");
  await expect.poll(async () => lines(await fileOf(page, "Links"), "node").length).toBe(2);
  const saved = await fileOf(page, "Links");
  expect(lines(saved, "edge")).toHaveLength(1);
  expect(lines(saved, "edge")[0]).toContain("from=n1 to=n2");
  const two = await cardAt(page, "n2");
  expect(Math.abs(two.x + two.w / 2 - target.x)).toBeLessThan(two.w);

  // Dragging onto a card that is there links to it rather than making another.
  await page.mouse.dblclick(stage.x + stage.width / 6, stage.y + (stage.height * 5) / 6);
  await page.keyboard.type("Third");
  await page.keyboard.press("Escape");
  const three = await cardAt(page, "n3");
  await page.mouse.move(three.x + three.w, three.y + three.h / 2);
  await page.mouse.down();
  const back = await cardAt(page, "n1");
  await page.mouse.move(back.x + back.w / 2, back.y + back.h / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => lines(await fileOf(page, "Links"), "edge").length).toBe(2);
  expect(lines(await fileOf(page, "Links"), "node")).toHaveLength(3);
});

test("closing the Folio straight after a change still saves it", async ({ page }) => {
  await newWhiteboard(page, "Quick");
  const stage = await page.getByTestId("whiteboard-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await page.mouse.dblclick(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.keyboard.type("Last thought");
  await page.keyboard.press("Escape");
  // Well inside the autosave pause: nothing has been written yet.
  expect(await fileOf(page, "Quick")).toBe("");
  await page.keyboard.press(`${mod}+k`);
  await page.getByTestId("palette-input").fill("Close Folio");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Open Folio…" })).toBeVisible();
  expect(await fileOf(page, "Quick")).toContain("Last thought");
});
