import { describe, expect, it } from "vitest";
import { emptyHistory, HISTORY, type History, record, redo, settle, undo } from "./history";
import { addNode, type Diagram, emptyDiagram } from "./model";
import { movable, translate } from "./selection";

/** The store's `apply`, without the store: note what is being replaced, then replace it. */
function step<T>(h: History<T>, current: T, next: T, gesture?: string): [History<T>, T] {
  return [record(h, current, gesture ?? null), next];
}

/** A drag as the stage performs it: every move measured from the drawing as it was. */
function dragged(
  h: History<Diagram>,
  doc: Diagram,
  id: string,
  moves: number,
): [History<Diagram>, Diagram] {
  const what = movable(doc, [{ kind: "node", id }]);
  let history = h;
  let now = doc;
  for (let i = 1; i <= moves; i += 1) {
    [history, now] = step(history, now, translate(doc, what, i * 4, 0), "drag");
  }
  return [settle(history, now), now];
}

describe("undo in the diagram editor", () => {
  it("takes a whole drag back in one step, however many moves it was", () => {
    const [placed, id] = addNode(emptyDiagram(), "card", 100, 100);
    const [h, moved] = dragged(emptyHistory(), placed, id, 80);
    expect(h.past).toHaveLength(1);
    expect(moved.nodes[0]?.x).not.toBe(placed.nodes[0]?.x);

    const back = undo(h, moved);
    // The very first ⌘Z after the drag puts the shape where it was picked up.
    expect(back?.doc).toBe(placed);
    expect(back?.history.past).toHaveLength(0);
  });

  it("does not let one long drag push out everything before it", () => {
    let h = emptyHistory<Diagram>();
    let doc = emptyDiagram();
    let id = "";
    for (let i = 0; i < 5; i += 1) {
      const [next, placed] = addNode(doc, "card", 100 + i * 200, 100);
      [h, doc] = step(h, doc, next);
      id = placed;
    }
    [h, doc] = dragged(h, doc, id, HISTORY * 4);
    // Five placements and the drag: six steps, where there used to be sixty copies of the drag.
    expect(h.past).toHaveLength(6);
    expect(h.past[0]?.nodes).toHaveLength(0);
  });

  it("makes two drags two steps, even though both are called a drag", () => {
    const [placed, id] = addNode(emptyDiagram(), "card", 100, 100);
    const [first, once] = dragged(emptyHistory(), placed, id, 10);
    const [second, twice] = dragged(first, once, id, 10);
    expect(second.past).toEqual([placed, once]);
    expect(undo(second, twice)?.doc).toBe(once);
  });

  it("makes a burst of typing in one label one step, and the next label another", () => {
    const [d, a] = addNode(emptyDiagram(), "card", 100, 100);
    const [start, b] = addNode(d, "card", 400, 100);
    const typed = (doc: Diagram, id: string, text: string): Diagram => ({
      ...doc,
      nodes: doc.nodes.map((n) => (n.id === id ? { ...n, text } : n)),
    });
    let h = emptyHistory<Diagram>();
    let doc = start;
    for (const text of [
      "T",
      "Th",
      "The",
      "The ",
      "The h",
      "The he",
      "The hei",
      "The heis",
      "The heist",
    ]) {
      [h, doc] = step(h, doc, typed(doc, a, text), `text:node:${a}`);
    }
    expect(h.past).toHaveLength(1);
    for (const text of ["A", "Af", "Aft", "Afte", "After"]) {
      [h, doc] = step(h, doc, typed(doc, b, text), `text:node:${b}`);
    }
    expect(h.past).toHaveLength(2);

    const back = undo(h, doc);
    expect(back?.doc.nodes.map((n) => n.text)).toEqual(["The heist", "Card"]);
    expect(back && undo(back.history, back.doc)?.doc).toBe(start);
  });

  it("starts a new step in the same label once the field has been left", () => {
    const [start, id] = addNode(emptyDiagram(), "card", 100, 100);
    const typed = (text: string): Diagram => ({
      ...start,
      nodes: start.nodes.map((n) => (n.id === id ? { ...n, text } : n)),
    });
    let h = emptyHistory<Diagram>();
    let doc = start;
    [h, doc] = step(h, doc, typed("One"), `text:node:${id}`);
    h = settle(h, doc);
    [h, doc] = step(h, doc, typed("One two"), `text:node:${id}`);
    expect(h.past).toHaveLength(2);
  });

  it("leaves no step behind for a drag that ended where it began", () => {
    const [placed, id] = addNode(emptyDiagram(), "card", 100, 100);
    const what = movable(placed, [{ kind: "node", id }]);
    let h = emptyHistory<Diagram>();
    let doc = placed;
    [h, doc] = step(h, doc, translate(placed, what, 40, 0), "drag");
    [h, doc] = step(h, doc, translate(placed, what, 0, 0), "drag");
    expect(doc).toBe(placed);
    expect(settle(h, doc).past).toHaveLength(0);
  });

  it("redoes what was undone, and forgets it once something new is done", () => {
    const [placed, id] = addNode(emptyDiagram(), "card", 100, 100);
    const [h, moved] = dragged(emptyHistory(), placed, id, 12);
    const back = undo(h, moved);
    if (!back) throw new Error("nothing to undo");
    const again = redo(back.history, back.doc);
    expect(again?.doc).toBe(moved);
    expect(again?.history.past).toEqual([placed]);
    expect(again && redo(again.history, again.doc)).toBeNull();

    const [other] = addNode(back.doc, "card", 300, 300);
    const [branched] = step(back.history, back.doc, other);
    expect(branched.future).toHaveLength(0);
  });

  it("undoes into the middle of a gesture without losing what came before it", () => {
    const [placed, id] = addNode(emptyDiagram(), "card", 100, 100);
    const what = movable(placed, [{ kind: "node", id }]);
    const [h, doc] = step(emptyHistory<Diagram>(), placed, translate(placed, what, 8, 0), "drag");
    // ⌘Z with the gesture still open — a label being typed — ends it and takes it back whole.
    const back = undo(h, doc);
    expect(back?.doc).toBe(placed);
    expect(back?.history.gesture).toBeNull();
  });

  it("has nothing to undo in a drawing nothing has been done to", () => {
    expect(undo(emptyHistory<Diagram>(), emptyDiagram())).toBeNull();
    expect(redo(emptyHistory<Diagram>(), emptyDiagram())).toBeNull();
  });

  it("keeps a bounded number of steps", () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < HISTORY + 25; i += 1) h = record(h, i);
    expect(h.past).toHaveLength(HISTORY);
    expect(h.past[0]).toBe(25);
  });
});
