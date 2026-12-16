import { describe, expect, it } from "vitest";
import type { DocLike } from "./outline";
import { useOutlineStore } from "./store";

/** A document that is only a list of top-level headings. */
const headings = (...texts: string[]): DocLike => ({
  forEach(f) {
    texts.forEach((text, i) => {
      f({ type: { name: "heading" }, attrs: { level: 1 }, textContent: text }, i * 10, i);
    });
  },
  content: { size: texts.length * 10 },
});

const texts = () => useOutlineStore.getState().items.map((i) => i.text);

describe("the outline when two editor views are alive at once", () => {
  it("falls back to the view that stays when the newer one is destroyed", () => {
    // StrictMode makes an editor twice and discards one a moment later: the discarded one
    // spoke last, and the one that stays will not speak again until its note changes.
    const stays = {};
    const discarded = {};
    useOutlineStore.getState().sync(stays, headings("One", "Two"), 0);
    useOutlineStore.getState().sync(discarded, headings("One", "Two"), 0);
    useOutlineStore.getState().release(discarded);
    expect(texts()).toEqual(["One", "Two"]);
    useOutlineStore.getState().release(stays);
    expect(texts()).toEqual([]);
  });

  it("is not cleared by a view that is not the one it describes", () => {
    const old = {};
    const now = {};
    useOutlineStore.getState().sync(old, headings("Old"), 0);
    useOutlineStore.getState().sync(now, headings("New"), 0);
    useOutlineStore.getState().release(old);
    expect(texts()).toEqual(["New"]);
    useOutlineStore.getState().release(now);
    expect(texts()).toEqual([]);
    expect(useOutlineStore.getState().owner).toBeNull();
  });
});
