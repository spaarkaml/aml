import { describe, expect, it } from "vitest";
import { addGroup, addNode, connect, type Diagram, emptyDiagram } from "./model";
import {
  boxBetween,
  duplicate,
  isSelected,
  movable,
  only,
  prune,
  removeAll,
  type Selection,
  toggle,
  translate,
  union,
  within,
} from "./selection";

/** Three cards in a row, the first two joined, and a group round the third. */
function scene(): { d: Diagram; a: string; b: string; c: string; g: string } {
  const [one, a] = addNode(emptyDiagram(), "card", 100, 100);
  const [two, b] = addNode(one, "card", 400, 100);
  const [three, c] = addNode(two, "card", 400, 400);
  const [four, g] = addGroup(three, "rect", 400, 400);
  return { d: connect(four, a, b), a, b, c, g };
}

const node = (id: string) => ({ kind: "node" as const, id });
const group = (id: string) => ({ kind: "group" as const, id });

describe("choosing several things", () => {
  it("adds with a Shift-click and takes away with another", () => {
    const { a, b } = scene();
    let s: Selection = [node(a)];
    s = toggle(s, node(b));
    expect(s).toEqual([node(a), node(b)]);
    s = toggle(s, node(a));
    expect(s).toEqual([node(b)]);
  });

  it("tells a shape and a group with the same id apart", () => {
    expect(isSelected([node("x")], group("x"))).toBe(false);
  });

  it("offers handles only to a thing selected alone", () => {
    const { a, b } = scene();
    expect(only([node(a)], "node")).toBe(a);
    expect(only([node(a)], "group")).toBeNull();
    expect(only([node(a), node(b)], "node")).toBeNull();
  });

  it("takes what a marquee touches, and a group only when it goes right round it", () => {
    const { d, a, b, c, g } = scene();
    // Across the top row: both cards up there, and not the one below.
    const top = within(d, boxBetween({ x: 0, y: 40 }, { x: 600, y: 160 }));
    expect(top).toEqual([node(a), node(b)]);
    // A small box inside the group takes the card it touches and leaves the group alone.
    const inside = within(d, boxBetween({ x: 380, y: 380 }, { x: 420, y: 420 }));
    expect(inside).toEqual([node(c)]);
    // Dragged the other way round and right round the group: the group and what is in it.
    const round = within(d, boxBetween({ x: 700, y: 700 }, { x: 200, y: 250 }));
    expect(round).toEqual([group(g), node(c)]);
  });

  it("joins a marquee to what Shift was holding without doubling anything", () => {
    const { a, b } = scene();
    expect(union([node(a)], [node(a), node(b)])).toEqual([node(a), node(b)]);
  });

  it("forgets whatever an undo took out of the drawing", () => {
    const { d, a, b } = scene();
    const kept: Selection = [node(a), node(b)];
    expect(prune(d, kept)).toBe(kept);
    expect(prune(d, [node(a), node("gone"), { kind: "edge", id: "e9" }])).toEqual([node(a)]);
  });
});

describe("moving several things", () => {
  it("moves the selection together and leaves the rest where it was", () => {
    const { d, a, b, c } = scene();
    const moved = translate(d, movable(d, [node(a), node(b)]), 40, -20);
    const at = (doc: Diagram, id: string) => doc.nodes.find((n) => n.id === id);
    expect(at(moved, a)?.x).toBe((at(d, a)?.x ?? 0) + 40);
    expect(at(moved, a)?.y).toBe((at(d, a)?.y ?? 0) - 20);
    expect(at(moved, b)?.x).toBe((at(d, b)?.x ?? 0) + 40);
    expect(at(moved, c)).toBe(at(d, c));
  });

  it("moves a selected group with what is standing in it", () => {
    const { d, c, g } = scene();
    const what = movable(d, [group(g)]);
    expect([...what.nodes]).toEqual([c]);
    const moved = translate(d, what, 100, 0);
    expect(moved.groups[0]?.x).toBe((d.groups[0]?.x ?? 0) + 100);
    expect(moved.nodes.find((n) => n.id === c)?.x).toBe(
      (d.nodes.find((n) => n.id === c)?.x ?? 0) + 100,
    );
  });

  it("gives back the same drawing when there is nowhere to go or nothing to move", () => {
    const { d, a } = scene();
    expect(translate(d, movable(d, [node(a)]), 0, 0)).toBe(d);
    expect(translate(d, movable(d, []), 12, 12)).toBe(d);
    // A link on its own does not move: it goes where its ends go.
    expect(translate(d, movable(d, [{ kind: "edge", id: "e1" }]), 12, 12)).toBe(d);
  });
});

describe("deleting several things", () => {
  it("deletes the whole selection, and the links of every shape in it", () => {
    const { d, a, c, g } = scene();
    const after = removeAll(d, [node(a), node(c), group(g)]);
    expect(after.nodes).toHaveLength(1);
    expect(after.groups).toHaveLength(0);
    // The link ran from a deleted shape, so it has nothing left to join.
    expect(after.edges).toHaveLength(0);
  });

  it("deletes a group without what was standing in it", () => {
    const { d, g } = scene();
    const after = removeAll(d, [group(g)]);
    expect(after.groups).toHaveLength(0);
    expect(after.nodes).toHaveLength(3);
  });

  it("deletes a link on its own and leaves its ends", () => {
    const { d } = scene();
    const after = removeAll(d, [{ kind: "edge", id: d.edges[0]?.id ?? "" }]);
    expect(after.edges).toHaveLength(0);
    expect(after.nodes).toHaveLength(3);
  });

  it("changes nothing when what was selected is already gone", () => {
    const { d } = scene();
    expect(removeAll(d, [node("gone")])).toBe(d);
  });
});

describe("duplicating", () => {
  it("sets a copy down beside the original and selects the copy", () => {
    const { d, a } = scene();
    const [after, copies] = duplicate(d, [node(a)]);
    expect(after.nodes).toHaveLength(4);
    expect(copies).toHaveLength(1);
    const original = d.nodes.find((n) => n.id === a);
    const copy = after.nodes.find((n) => n.id === copies[0]?.id);
    expect(copy?.id).not.toBe(a);
    expect(copy).toMatchObject({
      kind: original?.kind,
      text: original?.text,
      tone: original?.tone,
      w: original?.w,
      h: original?.h,
      x: (original?.x ?? 0) + 24,
      y: (original?.y ?? 0) + 24,
    });
    // The originals are untouched, down to being the same objects.
    expect(after.nodes.slice(0, 3)).toEqual(d.nodes);
  });

  it("copies a link when both its ends are copied, joined to the copies", () => {
    const { d, a, b } = scene();
    const labelled = { ...d, edges: d.edges.map((e) => ({ ...e, label: "then" })) };
    const [after, copies] = duplicate(labelled, [node(a), node(b)]);
    expect(after.edges).toHaveLength(2);
    const added = after.edges[1];
    expect(added?.id).not.toBe(after.edges[0]?.id);
    expect([added?.from, added?.to]).toEqual(copies.map((it) => it.id));
    expect(added?.label).toBe("then");
    expect(added?.kind).toBe(after.edges[0]?.kind);
  });

  it("does not copy a link when only one of its ends is", () => {
    const { d, a } = scene();
    const [after] = duplicate(d, [node(a)]);
    expect(after.edges).toHaveLength(1);
  });

  it("copies a group with what is standing in it", () => {
    const { d, g } = scene();
    const [after, copies] = duplicate(d, [group(g)]);
    expect(after.groups).toHaveLength(2);
    expect(after.nodes).toHaveLength(4);
    expect(copies.map((it) => it.kind)).toEqual(["group", "node"]);
    expect(new Set(after.groups.map((it) => it.id)).size).toBe(2);
  });

  it("gives every copy an id nothing else has", () => {
    const { d, a, b, c } = scene();
    const [after] = duplicate(d, [node(a), node(b), node(c)]);
    expect(new Set(after.nodes.map((n) => n.id)).size).toBe(6);
  });

  it("has nothing to copy in a link alone, or in nothing", () => {
    const { d } = scene();
    expect(duplicate(d, [])[0]).toBe(d);
    expect(duplicate(d, [{ kind: "edge", id: "e1" }])[0]).toBe(d);
  });
});
