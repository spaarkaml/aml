import { vi } from "vitest";

const ipc = { assetReadText: vi.fn(), assetWriteText: vi.fn(), assetWrite: vi.fn() };
vi.mock("@/ipc", () => ({ commands: ipc }));

const { useDiagramStore } = await import("./store");
const { diagramToSvg } = await import("./export");
const { fromSvg } = await import("./format");
const { addNode, emptyDiagram } = await import("./model");
const { movable, translate } = await import("./selection");

const s = () => useDiagramStore.getState();

/** A drag as the stage performs it: moves measured from where it began, then let go. */
function drag(id: string, dx: number, moves = 20): void {
  const base = s().doc;
  const what = movable(base, [{ kind: "node", id }]);
  for (let i = 1; i <= moves; i += 1) {
    s().apply(translate(base, what, (dx / moves) * i, 0), "drag");
  }
  s().commit();
}

beforeEach(() => {
  for (const fn of Object.values(ipc)) fn.mockReset();
  useDiagramStore.setState({ lastKind: "card" });
  s().create("notes/plan.md");
});

describe("the diagram editor's undo", () => {
  it("undoes a whole drag with the first ⌘Z after it, and redoes it", () => {
    s().place("card", 200, 200);
    const placed = s().doc;
    drag("n1", 160);
    const moved = s().doc;
    expect(moved.nodes[0]?.x).toBe((placed.nodes[0]?.x ?? 0) + 160);

    s().undo();
    expect(s().doc).toBe(placed);
    s().redo();
    expect(s().doc).toBe(moved);
    s().undo();
    s().undo();
    expect(s().doc.nodes).toHaveLength(0);
  });

  it("keeps everything done before a long drag", () => {
    for (let i = 0; i < 4; i += 1) s().place("card", 100 + i * 200, 100);
    drag("n4", 400, 500);
    expect(s().history.past).toHaveLength(5);
    for (let i = 0; i < 5; i += 1) s().undo();
    expect(s().doc.nodes).toHaveLength(0);
  });

  it("makes a name typed into a label one step", () => {
    s().place("card", 200, 200);
    for (const text of ["T", "Th", "The", "The ", "The k", "The ke", "The key"]) {
      s().patchNode("n1", { text }, "text:node:n1");
    }
    s().setEditing(null);
    expect(s().doc.nodes[0]?.text).toBe("The key");
    s().undo();
    expect(s().doc.nodes[0]?.text).toBe("Card");
    expect(s().doc.nodes).toHaveLength(1);
  });

  it("makes a run of nudges one step, and a nudge of something else another", () => {
    s().place("card", 200, 200);
    s().place("card", 500, 200);
    const start = s().doc;
    s().select([{ kind: "node", id: "n1" }]);
    for (let i = 0; i < 6; i += 1) s().nudge(4, 0);
    s().select([{ kind: "node", id: "n2" }]);
    s().nudge(0, 4);
    expect(s().doc.nodes[0]?.x).toBe((start.nodes[0]?.x ?? 0) + 24);
    s().undo();
    expect(s().doc.nodes[1]?.y).toBe(start.nodes[1]?.y);
    expect(s().doc.nodes[0]?.x).toBe((start.nodes[0]?.x ?? 0) + 24);
    s().undo();
    expect(s().doc).toBe(start);
  });

  it("forgets a selection the undo took away", () => {
    s().place("card", 200, 200);
    expect(s().selection).toEqual([{ kind: "node", id: "n1" }]);
    s().undo();
    expect(s().selection).toEqual([]);
    expect(s().editing).toBeNull();
  });
});

describe("placing", () => {
  it("keeps the tool in the hand, so the next click places another", () => {
    s().setTool("event");
    s().place("event", 100, 100);
    s().place("event", 300, 100);
    expect(s().tool).toBe("event");
    expect(s().doc.nodes).toHaveLength(2);
    s().setTool("select");
    expect(s().tool).toBe("select");
    // What a double-click on the empty page adds next.
    expect(s().lastKind).toBe("event");
  });

  it("starts with the card as the kind a double-click adds", () => {
    expect(s().lastKind).toBe("card");
  });

  it("selects the new shape with its label open, ready to be typed over", () => {
    s().place("card", 100, 100);
    expect(s().selection).toEqual([{ kind: "node", id: "n1" }]);
    expect(s().editing).toBe("n1");
    s().place("card", 300, 100);
    expect(s().editing).toBe("n2");
  });

  it("joins with a plain arrow and selects the new link", () => {
    s().place("card", 100, 100);
    s().place("card", 400, 100);
    s().link("n1", "n2");
    expect(s().doc.edges[0]).toMatchObject({ kind: "leads", label: "" });
    expect(s().selection).toEqual([{ kind: "edge", id: "e1" }]);
  });
});

describe("several things at once", () => {
  beforeEach(() => {
    s().place("card", 100, 100);
    s().place("card", 400, 100);
    s().place("card", 400, 400);
    s().link("n1", "n2");
    s().select([
      { kind: "node", id: "n1" },
      { kind: "node", id: "n2" },
    ]);
  });

  it("duplicates the selection with its links, selects the copy, and undoes as one step", () => {
    const before = s().doc;
    s().duplicateSelected();
    expect(s().doc.nodes).toHaveLength(5);
    expect(s().doc.edges).toHaveLength(2);
    expect(s().selection.map((it) => it.id)).toEqual(["n4", "n5"]);
    s().undo();
    expect(s().doc).toBe(before);
  });

  it("deletes the selection together", () => {
    s().removeSelected();
    expect(s().doc.nodes.map((n) => n.id)).toEqual(["n3"]);
    expect(s().doc.edges).toHaveLength(0);
    expect(s().selection).toEqual([]);
    s().undo();
    expect(s().doc.nodes).toHaveLength(3);
  });

  it("nudges the selection together and leaves the rest", () => {
    const before = s().doc;
    s().nudge(20, 0);
    expect(
      s().doc.nodes.map((n) => n.x - (before.nodes.find((b) => b.id === n.id)?.x ?? 0)),
    ).toEqual([20, 20, 0]);
  });
});

describe("leaving the editor", () => {
  it("closes at once when nothing has been done", () => {
    s().requestClose();
    expect(s().open).toBe(false);
    expect(s().confirming).toBe(false);
  });

  it("asks before throwing unsaved work away, and keeps it if told to", () => {
    s().place("card", 100, 100);
    expect(s().dirty).toBe(true);
    s().requestClose();
    expect(s().open).toBe(true);
    expect(s().confirming).toBe(true);
    s().keepEditing();
    expect(s().open).toBe(true);
    expect(s().confirming).toBe(false);
    expect(s().doc.nodes).toHaveLength(1);
  });

  it("goes when Discard is chosen", () => {
    s().place("card", 100, 100);
    s().requestClose();
    s().close();
    expect(s().open).toBe(false);
    expect(s().confirming).toBe(false);
  });

  it("has nothing to ask about once every change has been undone", () => {
    s().place("card", 100, 100);
    drag("n1", 80);
    s().undo();
    s().undo();
    expect(s().dirty).toBe(false);
    s().requestClose();
    expect(s().open).toBe(false);
  });

  it("stops asking as soon as the drawing is worked on again", () => {
    s().place("card", 100, 100);
    s().requestClose();
    s().place("card", 300, 100);
    expect(s().confirming).toBe(false);
  });

  it("is saved, and so free to close, after Insert", async () => {
    ipc.assetWrite.mockResolvedValue({
      status: "ok",
      data: { markdownPath: "assets/card.svg" },
    });
    s().place("card", 100, 100);
    const result = await s().save();
    expect(result).toEqual({ markdownPath: "assets/card.svg", fresh: true });
    expect(s().dirty).toBe(false);
    s().requestClose();
    expect(s().open).toBe(false);
  });
});

describe("opening a drawing that is already in a note", () => {
  it("opens it clean, and writes back what it holds when something off the page is added", async () => {
    const [saved] = addNode(emptyDiagram(), "belief", 300, 200);
    ipc.assetReadText.mockResolvedValue({ status: "ok", data: diagramToSvg(saved) });
    ipc.assetWriteText.mockResolvedValue({ status: "ok", data: null });
    await s().edit("notes/plan.md", "assets/belief.svg");
    expect(s().doc).toEqual(saved);
    expect(s().dirty).toBe(false);

    s().place("card", -400, -300);
    await s().save();
    const written = fromSvg(String(ipc.assetWriteText.mock.calls[0]?.[2]));
    const card = written?.nodes[1];
    if (!written || !card) throw new Error("nothing written");
    // The page that was written reaches the card: it is in the file, not cut off by it.
    expect(written.x).toBeLessThanOrEqual(card.x);
    expect(written.y).toBeLessThanOrEqual(card.y);
    expect(written.nodes).toEqual(s().doc.nodes);
  });

  it("does not carry the last drawing, or its unsaved state, into a file it cannot read", async () => {
    s().place("card", 100, 100);
    s().close();
    ipc.assetReadText.mockResolvedValue({ status: "ok", data: "<svg><rect/></svg>" });
    await s().edit("notes/plan.md", "assets/photo.svg");
    expect(s().error).toMatch(/not an AML diagram/);
    expect(s().doc.nodes).toHaveLength(0);
    expect(s().dirty).toBe(false);
    // And Save cannot overwrite somebody else's image with the empty page on screen.
    expect(await s().save()).toBeNull();
    expect(ipc.assetWriteText).not.toHaveBeenCalled();
    expect(ipc.assetWrite).not.toHaveBeenCalled();
  });
});

describe("Fit to drawing", () => {
  it("brings the page in round the drawing on every side, as one step", () => {
    s().place("card", -300, -200);
    s().fitToDrawing();
    const { doc } = s();
    const card = doc.nodes[0];
    if (!card) throw new Error("no card");
    expect(doc.x).toBeLessThan(card.x);
    expect(doc.x + doc.width).toBeGreaterThan(card.x + card.w);
    expect(doc.width).toBeLessThan(720);
    s().undo();
    expect(s().doc).toMatchObject({ x: 0, y: 0, width: 720, height: 520 });
  });

  it("changes nothing, and leaves nothing to save, when the page already fits", () => {
    s().place("card", 100, 100);
    s().fitToDrawing();
    const fitted = s().doc;
    const steps = s().history.past.length;
    s().fitToDrawing();
    expect(s().doc).toBe(fitted);
    expect(s().history.past).toHaveLength(steps);
  });
});
