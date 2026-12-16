import { describe, expect, it } from "vitest";
import { nearest, nearestTo } from "./navigate";

const card = (id: string, x: number, y: number, w = 100, h = 40) => ({ id, x, y, w, h });

describe("arrow keys on a Whiteboard", () => {
  const cards = [
    card("mid", 300, 300),
    card("right", 500, 300),
    card("far-right", 800, 300),
    card("left", 100, 300),
    card("up", 300, 200),
    card("down", 300, 400),
    card("diag-up-right", 460, 220),
  ];

  it("goes to the card you would point at, not just the closest centre", () => {
    expect(nearest(cards, "mid", "right")).toBe("right");
    expect(nearest(cards, "mid", "left")).toBe("left");
    expect(nearest(cards, "mid", "up")).toBe("up");
    expect(nearest(cards, "mid", "down")).toBe("down");
    // Almost straight ahead beats close by but mostly above.
    const set = [card("a", 0, 0), card("ahead", 300, 6), card("above", 40, -60)];
    expect(nearest(set, "a", "right")).toBe("ahead");
  });

  it("says nothing when nothing lies that way, or the origin is unknown", () => {
    expect(nearest(cards, "far-right", "right")).toBeNull();
    expect(nearest(cards, "nope", "right")).toBeNull();
    expect(nearest([card("only", 0, 0)], "only", "down")).toBeNull();
  });

  it("gives the same answer when the cards tie", () => {
    const tie = [card("o", 0, 0), card("a", 200, -60), card("b", 200, 60)];
    expect(nearest(tie, "o", "right")).toBe("a");
    expect(
      nearest(
        [...tie].reverse().filter((c) => c.id !== "x"),
        "o",
        "right",
      ),
    ).toBe("b");
    expect(nearest(tie, "o", "right")).toBe(nearest(tie, "o", "right"));
  });

  it("starts from the card nearest the middle of the view when nothing is selected", () => {
    expect(nearestTo(cards, { x: 350, y: 320 })).toBe("mid");
    expect(nearestTo(cards, { x: 880, y: 320 })).toBe("far-right");
    expect(nearestTo([], { x: 0, y: 0 })).toBeNull();
  });
});
