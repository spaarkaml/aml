import { expect, type Page, test } from "@playwright/test";

/** Where a shape is on screen, so a drag can start on one of its handles. */
async function shapeAt(page: Page, id: string) {
  const box = await page.evaluate(
    (n) =>
      (
        window as unknown as {
          __amlDiagramAt?: (id: string) => { x: number; y: number; w: number; h: number } | null;
        }
      ).__amlDiagramAt?.(n) ?? null,
    id,
  );
  if (!box) throw new Error(`no shape ${id}`);
  return box;
}

async function openNote(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Open Folio…" }).click();
  await page.getByTestId("folio-tree").getByText("chapters", { exact: true }).click();
  await page.getByTestId("folio-tree").getByText("04 Methods", { exact: true }).click();
  await expect(page.getByTestId("note-editor").locator("h1")).toHaveText("Methods");
}

/** A new, empty diagram on the Methods note, and where its stage is on screen. */
async function openDiagram(page: Page) {
  await openNote(page);
  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();
  const area = await page.getByTestId("diagram-stage").boundingBox();
  if (!area) throw new Error("no stage");
  return area;
}

/** Double-click the empty page: a card, with its label open. `fx`/`fy` are fractions of the stage. */
async function addCard(
  page: Page,
  area: { x: number; y: number; width: number; height: number },
  fx: number,
  fy: number,
  text: string,
) {
  await page.mouse.dblclick(area.x + area.width * fx, area.y + area.height * fy);
  await expect(page.getByTestId("diagram-label")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);
}

/** Right-click in the prose, which is how a diagram is started (WP-7.1). */
async function rightClickEditor(page: Page): Promise<void> {
  const box = await page.getByTestId("note-editor").locator("p").first().boundingBox();
  if (!box) throw new Error("no paragraph");
  await page.mouse.click(box.x + 8, box.y + box.height / 2, { button: "right" });
}

test("a diagram is drawn from the right-click menu and inserted into the note", async ({
  page,
}) => {
  await openNote(page);
  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();

  const stage = page.getByTestId("diagram-stage");
  const area = await stage.boundingBox();
  if (!area) throw new Error("no stage");

  // Place a person on the left and an event on the right.
  await page.getByTestId("diagram-tool-person").click();
  await page.mouse.click(area.x + area.width * 0.3, area.y + area.height * 0.45);
  await page.getByTestId("diagram-tool-event").click();
  await page.mouse.click(area.x + area.width * 0.7, area.y + area.height * 0.45);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("2 shapes");

  // The tool stays picked up after placing, so it is put down before anything is selected.
  await page.getByTestId("diagram-tool-select").click();

  // Join them: select the first, then drag from its east handle onto the second.
  const person = await shapeAt(page, "n1");
  await page.mouse.click(person.x + person.w / 2, person.y + person.h / 2);
  const handle = { x: person.x + person.w, y: person.y + person.h / 2 };
  const event = await shapeAt(page, "n2");
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(event.x + event.w / 2, event.y + event.h / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 link");

  // A new link claims nothing: a plain arrow with no label. Its meaning is chosen, not
  // inferred: this one suppresses rather than causes.
  await expect(page.locator("#diagram-edge-kind")).toHaveValue("leads");
  await expect(page.locator("#diagram-edge-label")).toHaveValue("");
  await page.locator("#diagram-edge-kind").selectOption("inhibits");

  await page.getByTestId("diagram-save").click();
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);

  // What lands in the note is an ordinary image, so the note stays plain markdown.
  const image = page.getByTestId("note-editor").locator("img.aml-image");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("data-src", /assets\/.*\.svg$/);
  // And the keyboard goes back to the note the drawing went into.
  expect(
    await page.evaluate(
      () => document.activeElement?.closest('[data-testid="note-editor"]') !== null,
    ),
  ).toBe(true);
});

test("a diagram in a note can be opened again and still knows what it means", async ({ page }) => {
  await openNote(page);
  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();

  const stage = page.getByTestId("diagram-stage");
  const area = await stage.boundingBox();
  if (!area) throw new Error("no stage");
  await page.getByTestId("diagram-tool-belief").click();
  await page.mouse.click(area.x + area.width * 0.4, area.y + area.height * 0.4);
  await page.locator("#diagram-text").fill("I will be judged");
  await page.getByTestId("diagram-save").click();
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);

  // Right-clicking the drawing offers to edit it, and the model comes back out of the file.
  const image = page.getByTestId("note-editor").locator("img.aml-image").first();
  await image.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Edit diagram" }).click();
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");
  await page.getByTestId("diagram-stage").click({ position: { x: 10, y: 10 } });
  const person = await shapeAt(page, "n1");
  await page.mouse.click(person.x + person.w / 2, person.y + person.h / 2);
  await expect(page.locator("#diagram-text")).toHaveValue("I will be judged");
  await expect(page.locator("#diagram-kind")).toHaveValue("belief");
});

test("shapes can be undone, and Escape leaves without touching the note", async ({ page }) => {
  await openNote(page);
  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();

  const area = await page.getByTestId("diagram-stage").boundingBox();
  if (!area) throw new Error("no stage");
  await page.getByTestId("diagram-tool-person").click();
  await page.mouse.click(area.x + area.width * 0.5, area.y + area.height * 0.5);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");

  await page.keyboard.press("Meta+z");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("0 shapes");

  // Escape backs out one thing at a time: first the tool goes down, then the editor closes —
  // at once, because with the shape undone there is nothing unsaved to ask about.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-tool-person")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);
  await expect(page.getByTestId("note-editor").locator("img.aml-image")).toHaveCount(0);
});

test("closing a diagram with unsaved work asks first, by every way out", async ({ page }) => {
  const area = await openDiagram(page);
  const backdrop = page.getByTestId("diagram-backdrop");
  const prompt = page.getByTestId("diagram-discard-prompt");
  await addCard(page, area, 0.5, 0.5, "The heist");
  await expect(backdrop).toContainText("Unsaved");

  // Escape from inside a field only leaves the field: the editor stays, and nothing is asked.
  await page.locator("#diagram-text").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#diagram-text")).not.toBeFocused();
  await expect(backdrop).toBeVisible();
  await expect(prompt).toHaveCount(0);

  // Escape with nothing else to back out of: asked, in the page, and Keep editing keeps it.
  await page.keyboard.press("Escape");
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText("Discard");
  await page.getByTestId("diagram-keep").click();
  await expect(prompt).toHaveCount(0);
  await expect(backdrop).toContainText("1 shape");
  await expect(page.getByTestId("diagram-stage")).toContainText("The heist");

  // The close button asks too, and Escape answers with the safe choice.
  await page.getByTestId("diagram-close").click();
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId("diagram-keep")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(prompt).toHaveCount(0);
  await expect(backdrop).toBeVisible();

  // So does a click outside the editor. Discard is the only thing that throws the work away.
  await page.mouse.click(4, area.y + area.height / 2);
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId("diagram-stage")).toContainText("The heist");
  await page.getByTestId("diagram-discard").click();
  await expect(backdrop).toHaveCount(0);
  await expect(page.getByTestId("note-editor").locator("img.aml-image")).toHaveCount(0);
});

test("a diagram with nothing unsaved closes at once, and Insert is still one click", async ({
  page,
}) => {
  const area = await openDiagram(page);
  await page.mouse.click(4, area.y + area.height / 2);
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);

  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();
  await addCard(page, area, 0.5, 0.5, "Act one");
  await page.getByTestId("diagram-save").click();
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);
  await expect(page.getByTestId("note-editor").locator("img.aml-image")).toHaveCount(1);

  // Opened again and left alone, it is still saved: nothing to ask on the way out.
  await page.getByTestId("note-editor").locator("img.aml-image").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Edit diagram" }).click();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("Saved");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);
});

test("one undo takes back one whole drag, and redo puts it back", async ({ page }) => {
  const area = await openDiagram(page);
  await addCard(page, area, 0.3, 0.4, "Mara");
  const before = await shapeAt(page, "n1");

  await page.mouse.move(before.x + before.w / 2, before.y + before.h / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.w / 2 + 160, before.y + before.h / 2 + 90, {
    steps: 30,
  });
  await page.mouse.up();
  const after = await shapeAt(page, "n1");
  expect(after.x - before.x).toBeGreaterThan(120);
  expect(after.y - before.y).toBeGreaterThan(60);

  // The first ⌘Z after the drag is the drag: back where it was picked up, and still there.
  await page.keyboard.press("Meta+z");
  expect(await shapeAt(page, "n1")).toEqual(before);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");
  await expect(page.getByTestId("diagram-stage")).toContainText("Mara");

  await page.keyboard.press("Meta+Shift+z");
  expect(await shapeAt(page, "n1")).toEqual(after);

  // The steps before the drag are all still there: the name, then the card itself.
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Meta+z");
  await expect(page.getByTestId("diagram-stage")).not.toContainText("Mara");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");
  await page.keyboard.press("Meta+z");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("0 shapes");
});

test("a tool stays picked up, so shapes are placed one after another", async ({ page }) => {
  const area = await openDiagram(page);
  const card = page.getByTestId("diagram-tool-card");
  // The plain card is the first tool there is.
  await expect(page.locator('[data-testid^="diagram-tool-"]').nth(1)).toHaveAttribute(
    "data-testid",
    "diagram-tool-card",
  );
  await card.click();
  await page.mouse.click(area.x + area.width * 0.25, area.y + area.height * 0.3);
  await page.mouse.click(area.x + area.width * 0.5, area.y + area.height * 0.3);
  await page.mouse.click(area.x + area.width * 0.75, area.y + area.height * 0.3);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("3 shapes");
  await expect(card).toHaveAttribute("aria-pressed", "true");

  // Escape leaves the label that is open, then puts the tool down; the editor stays.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("diagram-tool-select")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();

  // With the tool down a click places nothing, and a double-click on the empty page adds
  // one more of the kind last used.
  await page.mouse.click(area.x + area.width * 0.5, area.y + area.height * 0.7);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("3 shapes");
  await page.getByTestId("diagram-tool-event").click();
  await page.getByTestId("diagram-tool-select").click();
  await page.mouse.dblclick(area.x + area.width * 0.5, area.y + area.height * 0.7);
  await expect(page.getByTestId("diagram-backdrop")).toContainText("4 shapes");
  await expect(page.locator("#diagram-kind")).toHaveValue("event");
});

test("typing straight after placing a shape names it, and a double-click renames it", async ({
  page,
}) => {
  const area = await openDiagram(page);
  await page.getByTestId("diagram-tool-person").click();
  await page.mouse.click(area.x + area.width * 0.4, area.y + area.height * 0.4);
  // No field was clicked: the next keys are the name, in place of the placeholder.
  await page.keyboard.type("Mara");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("diagram-label")).toHaveCount(0);
  await expect(page.locator("#diagram-text")).toHaveValue("Mara");
  await expect(page.getByTestId("diagram-stage")).toContainText("Mara");
  await expect(page.getByTestId("diagram-stage")).not.toContainText("Person");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");

  // Double-click: the label opens where the shape is, with the old name selected.
  await page.getByTestId("diagram-tool-select").click();
  const shape = await shapeAt(page, "n1");
  await page.mouse.dblclick(shape.x + shape.w / 2, shape.y + shape.h / 2);
  const label = page.getByTestId("diagram-label");
  await expect(label).toBeFocused();
  await expect(label).toHaveValue("Mara");
  const box = await label.boundingBox();
  expect(Math.abs((box?.x ?? 0) - shape.x)).toBeLessThan(2);
  expect(Math.abs((box?.width ?? 0) - shape.w)).toBeLessThan(2);
  await page.keyboard.type("Ines");
  await page.keyboard.press("Enter");
  await expect(page.locator("#diagram-text")).toHaveValue("Ines");

  // Enter on the selected shape does the same, and Escape finishes without leaving the editor.
  await page.keyboard.press("Enter");
  await expect(label).toBeFocused();
  await page.keyboard.type("Zed");
  await page.keyboard.press("Escape");
  await expect(label).toHaveCount(0);
  await expect(page.locator("#diagram-text")).toHaveValue("Zed");
  await expect(page.getByTestId("diagram-backdrop")).toBeVisible();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");

  // One name is one step back, not one letter.
  await page.keyboard.press("Meta+z");
  await expect(page.locator("#diagram-text")).toHaveValue("Ines");
});

test("the editor keeps the keyboard, so nothing typed reaches the note behind it", async ({
  page,
}) => {
  await openNote(page);
  const note = page.getByTestId("note-editor");
  const before = await note.innerText();
  // Put the caret in the note first, as it is when a diagram is started from the slash menu.
  await note.locator("p").first().click();
  await rightClickEditor(page);
  await page.getByRole("menuitem", { name: "Insert diagram" }).click();
  await expect(page.getByRole("dialog", { name: "Diagram editor" })).toBeFocused();

  await page.keyboard.type("lost words");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  expect(await note.innerText()).toBe(before);

  // Still inside after using a control, and after the thing that had focus has gone.
  const area = await page.getByTestId("diagram-stage").boundingBox();
  if (!area) throw new Error("no stage");
  await addCard(page, area, 0.5, 0.5, "A");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("0 shapes");
  await page.keyboard.type("more lost words");
  expect(await note.innerText()).toBe(before);
  expect(
    await page.evaluate(
      () => document.querySelector('[role="dialog"]')?.contains(document.activeElement) ?? false,
    ),
  ).toBe(true);
});

test("several shapes are selected, moved, nudged, duplicated and deleted together", async ({
  page,
}) => {
  const area = await openDiagram(page);
  await addCard(page, area, 0.3, 0.3, "One");
  await addCard(page, area, 0.6, 0.3, "Two");
  await addCard(page, area, 0.45, 0.75, "Three");
  const one = await shapeAt(page, "n1");
  const two = await shapeAt(page, "n2");
  const three = await shapeAt(page, "n3");

  // A drag on the empty page is a marquee: round the top two, and not the third.
  await page.mouse.move(one.x - 30, one.y - 30);
  await page.mouse.down();
  await page.mouse.move(two.x + two.w + 30, two.y + two.h + 30, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("diagram-selected-count")).toContainText("2 things selected");

  // Dragging one of them moves both, as one step.
  await page.mouse.move(one.x + one.w / 2, one.y + one.h / 2);
  await page.mouse.down();
  await page.mouse.move(one.x + one.w / 2 + 40, one.y + one.h / 2 + 24, { steps: 10 });
  await page.mouse.up();
  const movedOne = await shapeAt(page, "n1");
  const movedTwo = await shapeAt(page, "n2");
  expect(movedOne.x - one.x).toBeGreaterThan(20);
  expect(movedTwo.x - two.x).toBeCloseTo(movedOne.x - one.x, 5);
  expect(movedTwo.y - two.y).toBeCloseTo(movedOne.y - one.y, 5);
  expect(await shapeAt(page, "n3")).toEqual(three);
  await page.keyboard.press("Meta+z");
  expect(await shapeAt(page, "n1")).toEqual(one);
  expect(await shapeAt(page, "n2")).toEqual(two);

  // The arrow keys nudge the selection, and Shift takes a longer step.
  await page.keyboard.press("ArrowRight");
  const nudged = (await shapeAt(page, "n1")).x - one.x;
  expect(nudged).toBeGreaterThan(0);
  expect((await shapeAt(page, "n2")).x - two.x).toBeCloseTo(nudged, 5);
  await page.keyboard.press("Shift+ArrowDown");
  expect((await shapeAt(page, "n1")).y - one.y).toBeCloseTo(nudged * 5, 3);
  expect(await shapeAt(page, "n3")).toEqual(three);

  // Shift-click adds the third, and takes it out again.
  await page.keyboard.down("Shift");
  await page.mouse.click(three.x + three.w / 2, three.y + three.h / 2);
  await expect(page.getByTestId("diagram-selected-count")).toContainText("3 things selected");
  await page.mouse.click(three.x + three.w / 2, three.y + three.h / 2);
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("diagram-selected-count")).toContainText("2 things selected");

  // ⌘D sets a copy of the selection down beside it and selects the copy; Delete removes it.
  await page.keyboard.press("Meta+d");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("5 shapes");
  await expect(page.getByTestId("diagram-selected-count")).toContainText("2 things selected");
  const copy = await shapeAt(page, "n4");
  expect(copy.x).toBeGreaterThan((await shapeAt(page, "n1")).x);
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("3 shapes");
  await page.keyboard.press("Meta+z");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("5 shapes");
});

test("links between duplicated shapes are duplicated with them", async ({ page }) => {
  const area = await openDiagram(page);
  await addCard(page, area, 0.3, 0.3, "Cause");
  await addCard(page, area, 0.6, 0.3, "Effect");
  const cause = await shapeAt(page, "n1");
  const effect = await shapeAt(page, "n2");
  await page.mouse.click(cause.x + cause.w / 2, cause.y + cause.h / 2);
  await page.mouse.move(cause.x + cause.w, cause.y + cause.h / 2);
  await page.mouse.down();
  await page.mouse.move(effect.x + effect.w / 2, effect.y + effect.h / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 link");

  await page.keyboard.press("Meta+a");
  await expect(page.getByTestId("diagram-selected-count")).toContainText("2 things selected");
  await page.keyboard.press("Meta+d");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("4 shapes, 2 links");
});

test("two fingers move the page and a pinch zooms it, as on the link graph", async ({ page }) => {
  const area = await openDiagram(page);
  await addCard(page, area, 0.5, 0.5, "Here");
  const before = await shapeAt(page, "n1");
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);

  // A two-finger scroll has a sideways part; it moves the page and changes no sizes.
  await page.mouse.wheel(30, 48);
  await expect.poll(async () => (await shapeAt(page, "n1")).x).toBeCloseTo(before.x - 30, 3);
  const panned = await shapeAt(page, "n1");
  expect(panned.y).toBeCloseTo(before.y - 48, 3);
  expect(panned.w).toBeCloseTo(before.w, 5);

  // A pinch arrives as a wheel with Control held: that zooms, about the pointer.
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -40);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await shapeAt(page, "n1")).w).toBeGreaterThan(before.w * 1.2);

  // With Space held, a drag on the empty page moves the page instead of drawing a marquee —
  // the way to move it with a mouse that has only a wheel.
  const zoomed = await shapeAt(page, "n1");
  await page.keyboard.down("Space");
  await page.mouse.move(area.x + 40, area.y + 40);
  await page.mouse.down();
  await page.mouse.move(area.x + 100, area.y + 75, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  const dragged = await shapeAt(page, "n1");
  expect(dragged.x - zoomed.x).toBeCloseTo(60, 3);
  expect(dragged.y - zoomed.y).toBeCloseTo(35, 3);

  // None of which is a change to the drawing.
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Meta+z");
  await expect(page.getByTestId("diagram-backdrop")).toContainText("0 shapes");
});

test("pressing on a group beside a link that crosses it takes the group", async ({ page }) => {
  const area = await openDiagram(page);
  await page.getByTestId("diagram-group-rect").click();
  // Two people standing in it, either side of its middle, placed by double-click: the kind a
  // double-click adds is whichever tool was last picked up.
  await page.getByTestId("diagram-tool-person").click();
  await page.getByTestId("diagram-tool-select").click();
  const centreX = area.x + area.width / 2;
  const centreY = area.y + area.height / 2;
  for (const [dx, name] of [
    [-90, "A"],
    [90, "B"],
  ] as const) {
    await page.mouse.dblclick(centreX + dx, centreY);
    await expect(page.getByTestId("diagram-label")).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  const a = await shapeAt(page, "n1");
  const b = await shapeAt(page, "n2");
  await page.mouse.click(a.x + a.w / 2, a.y + a.h / 2);
  await page.mouse.move(a.x + a.w, a.y + a.h / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 link");

  // Between the two people, a little below the link: in the group, and not on the line.
  const mid = { x: (a.x + a.w + b.x) / 2, y: a.y + a.h / 2 };
  await page.mouse.click(mid.x, mid.y + 6);
  await expect(page.locator("#diagram-group-text")).toHaveValue("Group");
  await expect(page.locator("#diagram-edge-kind")).toHaveCount(0);

  // Enter on the selected group opens its name with the old one selected, and Enter again
  // finishes it — one step back, like any other name.
  await page.keyboard.press("Enter");
  await expect(page.locator("#diagram-group-text")).toBeFocused();
  await page.keyboard.type("The crew");
  await page.keyboard.press("Enter");
  await expect(page.locator("#diagram-group-text")).not.toBeFocused();
  await expect(page.locator("#diagram-group-text")).toHaveValue("The crew");
  await expect(page.getByTestId("diagram-stage")).toContainText("The crew");
  await page.keyboard.press("Meta+z");
  await expect(page.locator("#diagram-group-text")).toHaveValue("Group");

  // On the line itself, a click is the link…
  await page.mouse.click(mid.x, mid.y);
  await expect(page.locator("#diagram-edge-kind")).toBeVisible();

  // …but a drag from there is still the group, and takes what stands in it along.
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 60, mid.y + 40, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("#diagram-group-text")).toBeVisible();
  expect((await shapeAt(page, "n1")).x - a.x).toBeGreaterThan(40);
  expect((await shapeAt(page, "n2")).x - b.x).toBeGreaterThan(40);
});

test("a shape dragged off the left of the page is still in the drawing when it is reopened", async ({
  page,
}) => {
  const area = await openDiagram(page);
  await addCard(page, area, 0.3, 0.5, "Prologue");
  const before = await shapeAt(page, "n1");
  // Out past the page's left and top edges, which is where a saved drawing used to be cut off.
  await page.mouse.move(before.x + before.w / 2, before.y + before.h / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + 24, area.y + 20, { steps: 12 });
  await page.mouse.up();
  // The page drawn in the editor has grown to hold it: its corner is no longer the origin.
  const corner = await page
    .getByTestId("diagram-stage")
    .locator("g > rect")
    .first()
    .evaluate((el) => [Number(el.getAttribute("x")), Number(el.getAttribute("y"))]);
  expect(corner[0]).toBeLessThan(0);
  expect(corner[1]).toBeLessThan(0);

  await page.getByTestId("diagram-save").click();
  await expect(page.getByTestId("diagram-backdrop")).toHaveCount(0);
  await page.getByTestId("note-editor").locator("img.aml-image").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Edit diagram" }).click();
  await expect(page.getByTestId("diagram-backdrop")).toContainText("1 shape");
  await expect(page.getByTestId("diagram-stage")).toContainText("Prologue");
  // Opened fitted to the page it was saved with, so the shape is on the stage, not off it.
  // Polled, because the fit follows the file being read by a render.
  const stage = await page.getByTestId("diagram-stage").boundingBox();
  if (!stage) throw new Error("no stage");
  await expect
    .poll(async () => {
      const at = await shapeAt(page, "n1");
      return at.x > stage.x && at.y > stage.y && at.x + at.w < stage.x + stage.width;
    })
    .toBe(true);
});
