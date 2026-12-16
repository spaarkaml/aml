import { describe, expect, it } from "vitest";
import { whiteboardToSvg } from "@/features/diagram/export";
import { fromSvg, isDiagram, metadataOf, parse, serialise } from "@/features/diagram/format";
import { addIdea, connect, type Diagram, emptyBoard } from "@/features/diagram/model";
import { bake, type Facts } from "./facts";

/** A Whiteboard with an idea, a Note's card, a link, and a frame. */
function sample(): Diagram {
  let d = emptyBoard();
  let a = "";
  let b = "";
  [d, a] = addIdea(d, "What if the bridge is out?\nsecond line", { x: -120, y: 40 }, "blue");
  [d, b] = addIdea(d, 'A "quoted" <idea> & more', { x: 220, y: 40 });
  d = connect(d, a, b);
  d = {
    ...d,
    nodes: [
      ...d.nodes,
      {
        id: "n3",
        kind: "card",
        x: 0,
        y: 200,
        w: 188,
        h: 60,
        tone: "green",
        text: "01 Arrival",
        sub: "She comes by night",
        meta: "Draft",
        ref: "part one/01 Arrival.md",
      },
    ],
    groups: [
      { id: "g1", shape: "rect", x: -160, y: 0, w: 600, h: 300, tone: "neutral", text: "Act one" },
    ],
  };
  return d;
}

describe("the Whiteboard file", () => {
  it("is a diagram file marked as a board, with the Note's text baked in", () => {
    const svg = whiteboardToSvg(sample());
    expect(isDiagram(svg)).toBe(true);
    const meta = metadataOf(svg) ?? "";
    expect(meta).toContain("aml-diagram 1");
    expect(meta.split("\n")[1]?.trim()).toBe("board 1");
    expect(meta).toContain('ref="part one/01 Arrival.md"');
    // Legible outside AML: the picture itself says what the Note said.
    expect(svg).toContain("01 Arrival");
    expect(svg).toContain("She comes by night");
  });

  it("round-trips: save, parse, save is the same bytes", () => {
    const first = whiteboardToSvg(sample());
    const read = fromSvg(first);
    expect(read?.board).toBe(true);
    expect(whiteboardToSvg(read as Diagram)).toBe(first);
    expect(whiteboardToSvg(fromSvg(whiteboardToSvg(read as Diagram)) as Diagram)).toBe(first);
  });

  it("writes the same bytes twice for the same content, whatever the page said before", () => {
    const d = sample();
    expect(whiteboardToSvg(d)).toBe(whiteboardToSvg(d));
    // Bounds come from the content, never from what was carried: a stale page changes nothing.
    expect(whiteboardToSvg({ ...d, x: 999, y: 999, width: 12, height: 12 })).toBe(
      whiteboardToSvg(d),
    );
  });

  it("keeps the model one item per line, and reads it back whole", () => {
    const d = sample();
    const text = serialise(d);
    const lines = text.split("\n");
    expect(lines.filter((l) => l.startsWith("node ")).length).toBe(d.nodes.length);
    expect(parse(text).nodes).toEqual(d.nodes);
    expect(parse(text).board).toBe(true);
  });

  it("keeps a card as it was last baked when its Note is not known", () => {
    const d = sample();
    expect(bake(d, null)).toBe(d);
    const none: Facts = new Map();
    expect(bake(d, none)).toBe(d);
  });

  it("reads an idea as a plain card in a reader that does not know the kind", () => {
    const svg = whiteboardToSvg(sample());
    const meta = metadataOf(svg) ?? "";
    const old = meta.replace(/kind=idea/g, "kind=wibble");
    const read = parse(old);
    expect(read.nodes.length).toBe(sample().nodes.length);
    expect(read.nodes.every((n) => n.kind !== ("wibble" as string))).toBe(true);
  });
});
