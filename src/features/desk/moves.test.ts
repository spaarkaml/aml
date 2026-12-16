import { type Box, step } from "./moves";

/** A box `w` × `h` with its corner at (x, y), named for where it is. */
const box = (ref: string, x: number, y: number, w = 100, h = 60): Box => ({
  ref,
  left: x,
  top: y,
  right: x + w,
  bottom: y + h,
});

const at = (boxes: Box[], ref: string) => boxes.findIndex((b) => b.ref === ref);
const go = (boxes: Box[], from: string | null, direction: Parameters<typeof step>[2]) => {
  const to = step(boxes, from === null ? null : at(boxes, from), direction);
  return to === null ? null : (boxes[to]?.ref ?? null);
};

/**
 * A Corkboard: part one is a full row of three and a short row of one; part two, further
 * down under its own heading, is a row of two.
 */
const cards = [
  box("a1", 0, 0),
  box("a2", 110, 0),
  box("a3", 220, 0),
  box("a4", 0, 70),
  box("b1", 0, 180),
  box("b2", 110, 180),
];

describe("moving the selection with the arrow keys", () => {
  it("goes along a row, and wraps to the next as a caret does", () => {
    expect(go(cards, "a1", "right")).toBe("a2");
    expect(go(cards, "a3", "right")).toBe("a4");
    expect(go(cards, "a4", "right")).toBe("b1");
    expect(go(cards, "b1", "left")).toBe("a4");
    expect(go(cards, "a4", "left")).toBe("a3");
  });

  it("stops at the ends rather than going round", () => {
    expect(go(cards, "a1", "left")).toBeNull();
    expect(go(cards, "b2", "right")).toBeNull();
    expect(go(cards, "a2", "up")).toBeNull();
    expect(go(cards, "b1", "down")).toBeNull();
  });

  it("goes down a column, to the card underneath", () => {
    expect(go(cards, "a1", "down")).toBe("a4");
    expect(go(cards, "a4", "down")).toBe("b1");
    expect(go(cards, "b1", "up")).toBe("a4");
    expect(go(cards, "a4", "up")).toBe("a1");
  });

  it("from above a gap, lands on the nearest card of the next row that has any", () => {
    // Nothing is under a3 in the short row: the nearest line is that row, and a4 is on it.
    expect(go(cards, "a3", "down")).toBe("a4");
    expect(go(cards, "a2", "down")).toBe("a4");
    // And back up from the second part, to whatever is most nearly overhead.
    expect(go(cards, "b2", "up")).toBe("a4");
  });

  it("with nothing selected, starts at the first card — or the last, going backwards", () => {
    expect(go(cards, null, "right")).toBe("a1");
    expect(go(cards, null, "down")).toBe("a1");
    expect(go(cards, null, "left")).toBe("b2");
    expect(go(cards, null, "up")).toBe("b2");
    expect(step([], null, "down")).toBeNull();
  });

  it("works the same on a grid of lanes: the lane's head, then its cells", () => {
    // Two lanes. Each has a head at the left; the second has no card in the first column.
    const lanes = [
      box("thread:Main", 0, 0, 120, 80),
      box("one", 130, 10),
      box("two", 240, 10),
      box("thread:Debt", 0, 90, 120, 80),
      box("three", 240, 100),
    ];
    expect(go(lanes, "one", "left")).toBe("thread:Main");
    expect(go(lanes, "thread:Main", "down")).toBe("thread:Debt");
    expect(go(lanes, "two", "down")).toBe("three");
    // Nothing is under `one` in the next lane: the nearest thing on that line is taken.
    expect(go(lanes, "one", "down")).toBe("thread:Debt");
    expect(go(lanes, "three", "up")).toBe("two");
  });

  it("walks a list of rows with either pair of arrows", () => {
    const rows = [box("r1", 0, 0, 200, 24), box("r2", 14, 24, 186, 24), box("r3", 0, 48, 200, 24)];
    expect(go(rows, "r1", "down")).toBe("r2");
    expect(go(rows, "r2", "down")).toBe("r3");
    expect(go(rows, "r3", "up")).toBe("r2");
    expect(go(rows, "r1", "right")).toBe("r2");
  });

  it("tells two cards of one document apart by where they are", () => {
    // A document on two threads has a card in each lane; the arrow starts from the one given.
    const twice = [box("x", 0, 0), box("y", 110, 0), box("x", 0, 70), box("z", 110, 70)];
    expect(step(twice, 0, "right")).toBe(1);
    expect(step(twice, 2, "right")).toBe(3);
    expect(step(twice, 0, "down")).toBe(2);
  });
});
