import { describe, expect, it } from "vitest";
import { diagramToSvg } from "./export";
import { fileNameFor, fromSvg, isDiagram, metadataOf, parse, serialise } from "./format";
import { addGroup, addNode, connect, emptyDiagram } from "./model";

function sample() {
  let d = emptyDiagram();
  [d] = addGroup(d, "circle", 200, 200);
  const [withSelf, selfId] = addNode(d, "self", 160, 160);
  const [withEvent, eventId] = addNode(withSelf, "event", 420, 160);
  d = connect(withEvent, eventId, selfId, "inhibits");
  d = {
    ...d,
    nodes: d.nodes.map((n) => (n.id === selfId ? { ...n, text: 'She said "stop"' } : n)),
    edges: d.edges.map((e) => ({ ...e, label: "−" })),
  };
  return d;
}

describe("the diagram file", () => {
  it("comes back out of its own text exactly as it went in", () => {
    const before = sample();
    const after = parse(serialise(before));
    expect(after).toEqual(before);
  });

  it("survives the round trip through a whole SVG", () => {
    const before = sample();
    const svg = diagramToSvg(before);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(isDiagram(svg)).toBe(true);
    expect(fromSvg(svg)).toEqual(before);
  });

  it("is one line per item, so a sync conflict is legible", () => {
    const text = serialise(sample());
    const lines = text.split("\n");
    expect(lines[0]).toBe("aml-diagram 1");
    expect(lines[1]).toMatch(/^size /);
    // header + size + one group + two nodes + one edge
    expect(lines).toHaveLength(6);
  });

  it("keeps quotes and angle brackets out of the XML's way", () => {
    const d = emptyDiagram();
    const [withNode, id] = addNode(d, "belief", 100, 100);
    const doc = {
      ...withNode,
      nodes: withNode.nodes.map((n) =>
        n.id === id ? { ...n, text: 'a < b & c > d, "quoted"' } : n,
      ),
    };
    const svg = diagramToSvg(doc);
    const meta = svg.slice(svg.indexOf("<metadata"), svg.indexOf("</metadata>"));
    // A stray `<` inside the metadata would end the element early and corrupt the file.
    expect(meta).toContain("&lt;");
    expect(meta).toContain("&amp;");
    expect(meta.slice(meta.indexOf(">") + 1)).not.toContain("<");
    expect(fromSvg(svg)?.nodes[0]?.text).toBe('a < b & c > d, "quoted"');
  });

  it("is not confused by somebody else's SVG", () => {
    expect(isDiagram('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')).toBe(false);
    expect(fromSvg("<svg></svg>")).toBeNull();
  });

  it("reads a diagram written by a later AML as much of itself as it understands", () => {
    const text = [
      "aml-diagram 9",
      "size w=400 h=300",
      "node id=n1 kind=person x=10 y=10 w=90 h=90 tone=teal text=A mood=anxious",
      "node id=n2 kind=hologram x=200 y=10 w=90 h=90 tone=fuchsia text=B",
      "edge id=e1 from=n1 to=n2 kind=telepathy tone=neutral label=?",
      "sparkle id=s1 x=4",
    ].join("\n");
    const d = parse(text);
    expect(d.nodes).toHaveLength(2);
    // An unknown kind becomes a plain note rather than nothing, and an unknown tone neutral.
    expect(d.nodes[1]?.kind).toBe("note");
    expect(d.nodes[1]?.tone).toBe("neutral");
    // An unknown link still joins the two things it joined.
    expect(d.edges[0]?.kind).toBe("directed");
    expect(d.nodes[0]?.text).toBe("A");
  });

  it("drops an edge whose ends are not in the file rather than drawing into nowhere", () => {
    const d = parse(
      [
        "aml-diagram 1",
        "node id=n1 kind=person x=0 y=0 w=90 h=90 tone=teal text=A",
        "edge id=e1 from=n1 to=ghost kind=directed tone=neutral label=",
      ].join("\n"),
    );
    expect(d.edges).toHaveLength(0);
  });

  it("names the file after what the drawing is about", () => {
    const d = emptyDiagram();
    const [withNode, id] = addNode(d, "belief", 0, 0);
    const named = {
      ...withNode,
      nodes: withNode.nodes.map((n) => (n.id === id ? { ...n, text: "Threat appraisal" } : n)),
    };
    expect(fileNameFor(named)).toBe("threat-appraisal.svg");
    expect(fileNameFor(emptyDiagram())).toBe("diagram.svg");
  });

  it("keeps a shape put left of and above the origin, through save, open and save again", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", -300, -120);
    [d] = addNode(d, "event", 200, 100);
    d = connect(d, "n1", "n2");

    const first = diagramToSvg(d);
    // The page reaches out to the shape: the viewBox starts left of and above the origin,
    // and the paper starts with it.
    const box = /viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(first);
    const [x, y, w, h] = (box?.slice(1) ?? []).map(Number);
    const card = d.nodes[0];
    if (!card || x === undefined || y === undefined || w === undefined || h === undefined) {
      throw new Error("no viewBox");
    }
    expect(x).toBeLessThanOrEqual(card.x);
    expect(y).toBeLessThanOrEqual(card.y);
    expect(x + w).toBeGreaterThanOrEqual(720);
    expect(y + h).toBeGreaterThanOrEqual(520);
    expect(first).toContain(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--paper)"/>`,
    );
    expect(first).toContain(`width="${w}" height="${h}"`);

    // Opened again, every shape is where it was put — not shifted to make room.
    const opened = fromSvg(first);
    expect(opened?.nodes).toEqual(d.nodes);
    expect(opened?.edges).toEqual(d.edges);
    expect(opened).toMatchObject({ x, y, width: w, height: h });

    // And saving what was opened writes the same file, byte for byte.
    if (!opened) throw new Error("not a diagram");
    expect(diagramToSvg(opened)).toBe(first);
  });

  it("writes a drawing that never left its page exactly as 0.6.0 wrote it", () => {
    // The text 0.6.0 put in a file, to the character: no corner on the size line.
    const text = [
      "aml-diagram 1",
      "size w=720 h=520",
      'group id=g1 shape=circle x=50 y=50 w=300 h=300 tone=slate text="System"',
      'node id=n1 kind=self x=112 y=112 w=96 h=96 tone=teal text="Subject"',
      'node id=n2 kind=event x=346 y=117 w=148 h=86 tone=amber text="Event"',
      'edge id=e1 from=n2 to=n1 kind=inhibits tone=neutral label="−"',
      'edge id=e2 from=n1 to=n2 kind=directed tone=neutral label=""',
    ].join("\n");
    const d = parse(text);
    expect(d).toMatchObject({ x: 0, y: 0, width: 720, height: 520 });
    expect(serialise(d)).toBe(text);
    // A link that says "influences" still says so, and a group keeps the name it was given.
    expect(d.edges[1]?.kind).toBe("directed");
    expect(d.groups[0]?.text).toBe("System");

    const svg = diagramToSvg(d);
    expect(svg).toContain('width="720" height="520" viewBox="0 0 720 520" role="img">');
    expect(svg).toContain('<rect width="720" height="520" fill="var(--paper)"/>');
  });

  it("reads a page with a corner, and one without as starting at the origin", () => {
    expect(parse("aml-diagram 1\nsize x=-64 y=-12 w=800 h=600")).toMatchObject({
      x: -64,
      y: -12,
      width: 800,
      height: 600,
    });
    expect(parse("aml-diagram 1\nsize w=800 h=600")).toMatchObject({ x: 0, y: 0 });
  });

  it("round-trips the card and the plain link, which 0.6.0 did not have", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", 100, 100);
    [d] = addNode(d, "card", 400, 100);
    d = connect(d, "n1", "n2");
    const text = serialise(d);
    expect(text).toContain("kind=card");
    expect(text).toContain("kind=leads");
    expect(parse(text)).toEqual(d);
  });

  it("carries its own paper, so it is readable on any background", () => {
    const svg = diagramToSvg(sample());
    expect(svg).toContain('fill="var(--paper)"');
    expect(svg).toContain("prefers-color-scheme:dark");
    expect(metadataOf(svg)).toContain("aml-diagram 1");
  });
});
