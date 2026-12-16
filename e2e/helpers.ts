import { expect, type Page } from "@playwright/test";

/**
 * The keys that move the caret to the start and end of a line. On a Mac, Home and End scroll
 * the page, as they do in every Mac app, and only fall back to moving the caret when there is
 * nothing to scroll — which, with the window itself fixed in place, is no longer guaranteed.
 * ⌘← and ⌘→ are what a Mac user presses for this.
 */
export const LINE_START = process.platform === "darwin" ? "Meta+ArrowLeft" : "Home";
export const LINE_END = process.platform === "darwin" ? "Meta+ArrowRight" : "End";

/**
 * Puts the caret at the end of the first element matching `selector` inside the editor.
 * ProseMirror adopts a mouse-placed caret asynchronously (on `selectionchange`), and a note
 * that has only just opened is still being given the focus, a frame later, with the caret
 * where the app wants it — which can undo a click that came between. So this asks whether the
 * editor's own selection is at the end of *that* block (the end of any block would be true of
 * a Daily note before the click), and clicks again if it is not.
 */
export async function clickEndOf(page: Page, selector: string): Promise<void> {
  const el = page.getByTestId("note-editor").locator(selector).first();
  await expect(async () => {
    // The end of the block's *last line*: on a narrow window a paragraph wraps, and the
    // line-end key (⌘→ on a Mac) only reaches the end of the line the click landed on.
    const box = await el.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      const last = rects[rects.length - 1] ?? node.getBoundingClientRect();
      return { x: last.right, y: last.top + last.height / 2 };
    });
    await page.mouse.click(box.x - 2, box.y);
    await page.keyboard.press(LINE_END);
    await expect
      .poll(
        () =>
          el.evaluate((node) => {
            const e = (
              window as unknown as {
                __amlEditor?: {
                  state: {
                    selection: {
                      from: number;
                      $from: { parentOffset: number; parent: { content: { size: number } } };
                    };
                  };
                  view: { domAtPos: (pos: number) => { node: Node } };
                };
              }
            ).__amlEditor;
            if (!e) return false;
            const { from, $from } = e.state.selection;
            return (
              $from.parentOffset === $from.parent.content.size &&
              node.contains(e.view.domAtPos(from).node)
            );
          }),
        { message: "caret at the end of that block", timeout: 1000 },
      )
      .toBe(true);
  }).toPass({ timeout: 8000 });
}

/** Waits for the editor to have focused itself after mounting (one frame after render). */
export async function waitForEditor(page: Page): Promise<void> {
  await expect(page.getByTestId("note-editor").locator(".ProseMirror")).toBeFocused();
}
