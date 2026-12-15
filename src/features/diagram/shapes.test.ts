import { describe, expect, it } from "vitest";
import {
  addGroup,
  addNode,
  anchor,
  centre,
  connect,
  type Diagram,
  type DiagramEdge,
  type DiagramNode,
  EDGE_LABELS,
  emptyDiagram,
  extent,
  FAMILIES,
  framed,
  KINDS,
  membersOf,
  removeNode,
} from "./model";
import { edgeGeometry, innerOutlineOf, outlineOf, wrapText } from "./shapes";

function node(over: Partial<DiagramNode> = {}): DiagramNode {
  return { id: "n", kind: "behaviour", x: 0, y: 0, w: 100, h: 60, tone: "teal", text: "", ...over };
}

describe("text wrapping", () => {
  it("breaks on words and never mid-word", () => {
    const lines = wrapText("the salt flats at dusk", 90);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe("the salt flats at dusk");
  });

  it("keeps a word that cannot fit rather than dropping it", () => {
    expect(wrapText("counterintelligence", 40)).toEqual(["counterintelligence"]);
  });

  it("honours the line breaks you typed", () => {
    expect(wrapText("one\ntwo", 400)).toEqual(["one", "two"]);
  });

  it("stops at four lines: past that it is a paragraph, not a label", () => {
    expect(wrapText("a b c d e f g h i j k l", 20)).toHaveLength(4);
  });
});

describe("outlines", () => {
  it("gives every kind a path", () => {
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      const d = outlineOf(node({ kind }));
      expect(d.startsWith("M"), kind).toBe(true);
      expect(d).not.toContain("NaN");
    }
  });

  it("doubles only the two kinds that are drawn doubled", () => {
    expect(innerOutlineOf(node({ kind: "self" }))).not.toBeNull();
    expect(innerOutlineOf(node({ kind: "outcome" }))).not.toBeNull();
    expect(innerOutlineOf(node({ kind: "person" }))).toBeNull();
  });
});

describe("where a link meets a shape", () => {
  it("stops on the boundary, not at the centre", () => {
    const a = node({ id: "a", kind: "person", x: 0, y: 0, w: 100, h: 100 });
    const at = anchor(a, { x: 400, y: 50 });
    expect(at.x).toBeCloseTo(100, 1);
    expect(at.y).toBeCloseTo(50, 1);
  });

  it("follows the ellipse for a round shape rather than its corner", () => {
    const a = node({ id: "a", kind: "person", x: 0, y: 0, w: 100, h: 100 });
    const at = anchor(a, { x: 200, y: 200 });
    // On the circle of radius 50 about (50,50), not at the box corner (100,100).
    expect(Math.hypot(at.x - 50, at.y - 50)).toBeCloseTo(50, 1);
  });

  it("puts an arrowhead on the target and only on the target", () => {
    const a = node({ id: "a", x: 0, y: 0 });
    const b = node({ id: "b", x: 300, y: 0 });
    const edge: DiagramEdge = {
      id: "e",
      from: "a",
      to: "b",
      kind: "directed",
      tone: "neutral",
      label: "",
    };
    expect(edgeGeometry(edge, a, b).heads).toHaveLength(1);
    expect(edgeGeometry({ ...edge, kind: "mutual" }, a, b).heads).toHaveLength(2);
    expect(edgeGeometry({ ...edge, kind: "plain" }, a, b).heads).toHaveLength(0);
  });

  it("draws the notations that mean something different from an arrow", () => {
    const a = node({ id: "a", x: 0, y: 0 });
    const b = node({ id: "b", x: 300, y: 0 });
    const base: DiagramEdge = {
      id: "e",
      from: "a",
      to: "b",
      kind: "close",
      tone: "neutral",
      label: "",
    };
    expect(edgeGeometry(base, a, b).twin).not.toBeNull();
    expect(edgeGeometry({ ...base, kind: "cutoff" }, a, b).cut).not.toBeNull();
    expect(edgeGeometry({ ...base, kind: "cutoff" }, a, b).dashed).toBe(true);
    // Conflict is a saw-tooth, so its path has many segments rather than one.
    expect(
      edgeGeometry({ ...base, kind: "conflict" }, a, b).path.split("L").length,
    ).toBeGreaterThan(5);
  });
});

describe("the document", () => {
  it("places a new shape by its centre, where you pointed", () => {
    const [d, id] = addNode(emptyDiagram(), "person", 200, 150);
    const placed = d.nodes.find((n) => n.id === id);
    expect(placed && centre(placed)).toEqual({ x: 200, y: 150 });
  });

  it("takes an edge away with the node it was attached to", () => {
    let d = emptyDiagram();
    const [one, a] = addNode(d, "person", 0, 0);
    const [two, b] = addNode(one, "event", 300, 0);
    d = connect(two, a, b);
    expect(d.edges).toHaveLength(1);
    expect(removeNode(d, a).edges).toHaveLength(0);
  });

  it("refuses to join a thing to itself", () => {
    const [d, a] = addNode(emptyDiagram(), "person", 0, 0);
    expect(connect(d, a, a).edges).toHaveLength(0);
  });

  it("counts a group's members by where they are standing", () => {
    let d = emptyDiagram();
    const [withGroup, g] = addGroup(d, "circle", 200, 200);
    const [withInside] = addNode(withGroup, "person", 200, 200);
    const [withOutside] = addNode(withInside, "person", 650, 480);
    d = withOutside;
    const group = d.groups.find((it) => it.id === g);
    expect(group && membersOf(d, group)).toHaveLength(1);
  });

  it("fits the page to what is drawn on it", () => {
    const [d] = addNode(emptyDiagram(), "person", 900, 700);
    const box = extent(d);
    // The page reaches past the shape — which, now that a page has a corner of its own, is a
    // statement about its far edge rather than about its width.
    expect(box.x + box.width).toBeGreaterThan(900);
    expect(box.y + box.height).toBeGreaterThan(700);
  });

  it("fits on all four sides, so a shape left of or above the origin is inside the page", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", -400, -300);
    [d] = addNode(d, "card", 200, 100);
    const page = extent(d);
    for (const n of d.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(page.x + 32);
      expect(n.y).toBeGreaterThanOrEqual(page.y + 32);
      expect(n.x + n.w).toBeLessThanOrEqual(page.x + page.width - 32);
      expect(n.y + n.h).toBeLessThanOrEqual(page.y + page.height - 32);
    }
    expect(page.x).toBeLessThan(0);
    expect(page.y).toBeLessThan(0);
  });

  it("fits tightly: the page comes in to the drawing as well as going out to it", () => {
    const [d] = addNode(emptyDiagram(), "card", 2000, 1500);
    const page = extent(d);
    // A small drawing sits in the middle of the least page rather than in its corner.
    expect(page).toMatchObject({ width: 320, height: 240 });
    const n = d.nodes[0];
    expect(n && centre(n).x - page.x).toBe(page.width / 2);
    expect(n && centre(n).y - page.y).toBe(page.height / 2);
  });

  it("gives an empty drawing the least page, at the origin", () => {
    expect(extent(emptyDiagram())).toEqual({ x: 0, y: 0, width: 320, height: 240 });
  });
});

describe("the page a drawing is saved with", () => {
  const holds = (d: Diagram) =>
    [...d.nodes, ...d.groups].every(
      (it) =>
        it.x >= d.x && it.y >= d.y && it.x + it.w <= d.x + d.width && it.y + it.h <= d.y + d.height,
    );

  it("is left exactly alone when the drawing already fits on it", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", 100, 100);
    // Touching the edge is still on the page: nothing is cut off, so nothing changes.
    [d] = addNode(d, "card", 720 - 84, 520 - 38);
    expect(framed(d)).toBe(d);
  });

  it("grows to the left and upwards for a shape dragged past the origin", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", -200, -90);
    const page = framed(d);
    expect(holds(d)).toBe(false);
    expect(holds(page)).toBe(true);
    expect(page.x).toBeLessThan(0);
    expect(page.y).toBeLessThan(0);
    // The far sides were not overrun, so they stay where they were.
    expect(page.x + page.width).toBe(720);
    expect(page.y + page.height).toBe(520);
    // And the shapes have not been moved to make it so.
    expect(page.nodes).toBe(d.nodes);
  });

  it("grows to the right and downwards, as it always could", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", 900, 700);
    const page = framed(d);
    expect(holds(page)).toBe(true);
    expect(page).toMatchObject({ x: 0, y: 0 });
    expect(page.width).toBeGreaterThan(900);
  });

  it("grows for a group as it does for a shape", () => {
    let d = emptyDiagram();
    [d] = addGroup(d, "circle", 0, 0);
    expect(holds(framed(d))).toBe(true);
  });

  it("settles: a page that has grown does not grow again", () => {
    let d = emptyDiagram();
    [d] = addNode(d, "card", -200, 900);
    const once = framed(d);
    expect(framed(once)).toBe(once);
  });

  it("never shrinks, so opening and saving a drawing does not re-crop it", () => {
    const [d] = addNode(emptyDiagram(), "card", 360, 260);
    expect(framed(d)).toMatchObject({ x: 0, y: 0, width: 720, height: 520 });
  });
});

describe("the plain vocabulary", () => {
  it("offers the card first, and says nothing about what is written on it", () => {
    expect(Object.keys(KINDS)[0]).toBe("card");
    expect(FAMILIES[0]).toBe(KINDS.card.family);
    expect(KINDS.card.tone).toBe("neutral");
    // Rounded corners: arcs in the outline, and four straight sides between them.
    expect(outlineOf(node({ kind: "card" }))).toMatch(/A12 12/);
  });

  it("keeps every kind a drawing may already be using", () => {
    for (const kind of [
      "person",
      "self",
      "people",
      "institution",
      "belief",
      "feeling",
      "behaviour",
      "body",
      "event",
      "channel",
      "message",
      "outcome",
      "note",
    ]) {
      expect(KINDS, kind).toHaveProperty(kind);
    }
    for (const kind of [
      "directed",
      "mutual",
      "inhibits",
      "weak",
      "flow",
      "close",
      "conflict",
      "cutoff",
      "plain",
    ]) {
      expect(EDGE_LABELS, kind).toHaveProperty(kind);
    }
    expect(EDGE_LABELS.directed).toBe("Influences");
  });

  it("puts every kind in a family the palette shows", () => {
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      expect(FAMILIES, kind).toContain(KINDS[kind].family);
    }
  });

  it("joins two things with a plain unlabelled arrow unless told otherwise", () => {
    const [one, a] = addNode(emptyDiagram(), "card", 0, 0);
    const [two, b] = addNode(one, "card", 300, 0);
    const edge = connect(two, a, b).edges[0];
    expect(edge).toMatchObject({ kind: "leads", label: "", tone: "neutral" });
    expect(EDGE_LABELS.leads).toBe("Leads to");
    expect(Object.keys(EDGE_LABELS)[0]).toBe("leads");
    // Drawn as an arrow into the target: one head, at one end, on a solid line.
    const [from, to] = two.nodes;
    if (!edge || !from || !to) throw new Error("no edge");
    const g = edgeGeometry(edge, from, to);
    expect(g.heads).toHaveLength(1);
    expect(g.dashed).toBe(false);
    expect(g).toEqual(edgeGeometry({ ...edge, kind: "directed" }, from, to));
  });

  it("names a new group for what it is", () => {
    const [d] = addGroup(emptyDiagram(), "rect", 200, 200);
    expect(d.groups[0]?.text).toBe("Group");
  });
});
