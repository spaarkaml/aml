import { addIdea, connect, type Diagram, emptyBoard } from "@/features/diagram/model";
import { anchorOf, refsOf, selectionOf } from "./boardSelection";
import { boardRef, noteRef } from "./selection";

/**
 * The Desk's one selection and the stage's own: a Note's card is the Note, whatever else is
 * on the Whiteboard is named by the file and the id.
 */

const PROJECT = "Book";
const FILE = "Book/whiteboards/Ideas.svg";

/** An idea, a Note's card, a second idea linked from the first, and a frame. */
function board(): Diagram {
  let d = emptyBoard();
  [d] = addIdea(d, "Mara finds the letter", { x: 0, y: 0 });
  [d] = addIdea(d, "She burns it", { x: 0, y: 100 });
  d = connect(d, "n1", "n2");
  d = {
    ...d,
    nodes: [
      ...d.nodes,
      {
        id: "n3",
        kind: "card",
        x: 300,
        y: 0,
        w: 188,
        h: 44,
        tone: "neutral",
        text: "01 Arrival",
        ref: "one/01 Arrival.md",
      },
    ],
    groups: [
      { id: "g1", shape: "rect", x: -20, y: -40, w: 500, h: 220, tone: "neutral", text: "Act" },
    ],
  };
  return d;
}

describe("the Desk's selection and the Whiteboard's", () => {
  it("names what the stage selected by what it is", () => {
    const d = board();
    expect(
      refsOf(d, PROJECT, FILE, [
        { kind: "node", id: "n1" },
        { kind: "node", id: "n3" },
        { kind: "edge", id: d.edges[0]?.id ?? "" },
        { kind: "group", id: "g1" },
      ]),
    ).toEqual([
      boardRef("idea", FILE, "n1"),
      // A Note's card is the Note's, so it is the same thing in every lens.
      noteRef("Book/one/01 Arrival.md"),
      boardRef("link", FILE, d.edges[0]?.id ?? ""),
      boardRef("frame", FILE, "g1"),
    ]);
  });

  it("selects on the stage what the Desk selected that is on this Whiteboard", () => {
    const d = board();
    const refs = [
      noteRef("Book/one/01 Arrival.md"),
      boardRef("idea", FILE, "n2"),
      boardRef("frame", FILE, "g1"),
    ];
    expect(selectionOf(d, PROJECT, FILE, refs)).toEqual([
      { kind: "node", id: "n3" },
      { kind: "node", id: "n2" },
      { kind: "group", id: "g1" },
    ]);
    // …and round again, in the same order.
    expect(refsOf(d, PROJECT, FILE, selectionOf(d, PROJECT, FILE, refs))).toEqual(refs);
  });

  it("leaves to the Desk what the stage has no mark for", () => {
    const d = board();
    expect(
      selectionOf(d, PROJECT, FILE, [
        // A Note with no card here, a Thread, a part, an idea on another Whiteboard, and one
        // that is gone.
        noteRef("Book/one/02 The road.md"),
        "thread:Debt",
        "part:one",
        boardRef("idea", "Book/whiteboards/Other.svg", "n1"),
        boardRef("idea", FILE, "n99"),
      ]),
    ).toEqual([]);
  });

  it("does not take a Note's card for an idea of the same id", () => {
    const d = board();
    // n3 is a Note's card: it is selected as the Note, never as `idea:…#n3`.
    expect(selectionOf(d, PROJECT, FILE, [boardRef("idea", FILE, "n3")])).toEqual([]);
  });

  it("puts a new idea against the last selected card that is on this Whiteboard", () => {
    const d = board();
    expect(anchorOf(d, PROJECT, FILE, [])).toBeUndefined();
    expect(anchorOf(d, PROJECT, FILE, [boardRef("idea", FILE, "n1")])?.id).toBe("n1");
    expect(
      anchorOf(d, PROJECT, FILE, [boardRef("idea", FILE, "n1"), noteRef("Book/one/01 Arrival.md")])
        ?.id,
    ).toBe("n3");
    // A Note with no card here is nothing to put an idea under.
    expect(anchorOf(d, PROJECT, FILE, [noteRef("Book/one/02 The road.md")])).toBeUndefined();
    // And a frame is not a card.
    expect(anchorOf(d, PROJECT, FILE, [boardRef("frame", FILE, "g1")])).toBeUndefined();
  });
});
