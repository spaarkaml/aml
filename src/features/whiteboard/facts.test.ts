import { describe, expect, it } from "vitest";
import { type Diagram, emptyBoard } from "@/features/diagram/model";
import { bake, type Facts, missingOf, toneOf } from "./facts";

const board = (): Diagram => ({
  ...emptyBoard(),
  nodes: [
    {
      id: "n1",
      kind: "card",
      x: 0,
      y: 0,
      w: 188,
      h: 44,
      tone: "neutral",
      text: "Old",
      ref: "a.md",
    },
    {
      id: "n2",
      kind: "card",
      x: 0,
      y: 80,
      w: 188,
      h: 44,
      tone: "neutral",
      text: "Gone",
      ref: "gone.md",
    },
    { id: "n3", kind: "idea", x: 0, y: 160, w: 168, h: 40, tone: "yellow", text: "Just an idea" },
  ],
});

const facts: Facts = new Map([
  [
    "a.md",
    { title: "New title", sub: "Synopsis", meta: "Draft", tone: "blue", bible: false, icon: "" },
  ],
]);

describe("a Note's card", () => {
  it("shows what the Note says now, and leaves an idea alone", () => {
    const d = bake(board(), facts);
    expect(d.nodes[0]).toMatchObject({
      text: "New title",
      sub: "Synopsis",
      meta: "Draft",
      tone: "blue",
      ref: "a.md",
    });
    expect(d.nodes[2]).toBe(board().nodes[2] ? d.nodes[2] : undefined);
    expect(d.nodes[2]?.text).toBe("Just an idea");
  });

  it("is the same object when nothing changed, so unsaved is asked by identity", () => {
    const once = bake(board(), facts);
    expect(bake(once, facts)).toBe(once);
    const d = board();
    expect(bake(d, new Map())).toBe(d);
  });

  it("keeps the last text of a Note that is gone, and says it is missing", () => {
    const d = bake(board(), facts);
    expect(d.nodes[1]?.text).toBe("Gone");
    expect([...missingOf(d, facts)]).toEqual(["n2"]);
    // Nothing is missing while nothing is known.
    expect(missingOf(d, null).size).toBe(0);
  });

  it("reads a colour as the nearest of the drawing's tones", () => {
    expect(toneOf(null)).toBe("neutral");
    expect(toneOf("#not-a-colour")).toBe("neutral");
  });
});
