/**
 * The diagram model (WP-7.1).
 *
 * A diagram is nodes, edges and groups with real coordinates: you put things where they mean
 * something, and nothing moves them afterwards. That is the whole reason this exists instead
 * of a Mermaid fence — a formulation, a genogram or a causal loop is a *positional* drawing,
 * and an auto-layout engine destroys the meaning it is supposed to carry.
 *
 * Everything here is pure and has no opinion about how it is drawn. `Shapes.tsx` draws it and
 * `format.ts` writes it down; both are tested against this.
 */

/** What a node *is*. The shape follows from the kind, so the drawing cannot contradict it. */
export type NodeKind =
  // Plain: a card for free text, which is what most planning is made of
  | "card"
  // People and actors
  | "person"
  | "self"
  | "people"
  | "institution"
  // Mind
  | "belief"
  | "feeling"
  | "behaviour"
  | "body"
  // World
  | "event"
  | "channel"
  | "message"
  | "outcome"
  | "note";

/** How one thing bears on another. */
export type EdgeKind =
  | "leads"
  | "directed"
  | "mutual"
  | "inhibits"
  | "weak"
  | "flow"
  | "close"
  | "conflict"
  | "cutoff"
  | "plain";

export type GroupShape = "circle" | "rect";

/**
 * A colour by name, never by value: the name is what the file stores, so a diagram drawn
 * today still resolves through whatever `tokens.css` says tomorrow (ADR-013).
 */
export type Tone =
  | "neutral"
  | "teal"
  | "salmon"
  | "purple"
  | "green"
  | "amber"
  | "blue"
  | "magenta"
  | "sea"
  | "rust"
  | "olive"
  | "cyan"
  | "slate"
  // The two highlight tones an idea can be on that are not also a shape's colour (WP-7.7).
  | "yellow"
  | "orange";

/** A tone a shape, a link or a group can be drawn in: one with a literal of its own. */
export type ShapeTone = Exclude<Tone, "neutral" | "yellow" | "orange">;

/** The palette the diagram editor offers. An idea's tones are `IDEA_TONES`, further down. */
export const TONES: (ShapeTone | "neutral")[] = [
  "neutral",
  "teal",
  "salmon",
  "purple",
  "green",
  "amber",
  "blue",
  "magenta",
  "sea",
  "rust",
  "olive",
  "cyan",
  "slate",
];

/**
 * The literal each tone resolves to when the diagram is read outside AML.
 *
 * These are the Corkboard's colours (`features/project/project.ts`), which were chosen to be
 * distinguishable from one another; `neutral` is the only one that follows the reader's
 * light/dark setting, because it is structure rather than a decision.
 */
export const TONE_HEX: Record<ShapeTone, string> = {
  teal: "#006078",
  salmon: "#e37c78",
  purple: "#7a5c9e",
  green: "#4c8b5a",
  amber: "#c08a2e",
  blue: "#2f6fb3",
  magenta: "#b0447a",
  sea: "#3f9b8e",
  rust: "#b5562f",
  olive: "#7d8b2f",
  cyan: "#82bac4",
  slate: "#6d7b8c",
};

/** The four highlight tones (WP-3.11), which are what an idea on a Whiteboard is written on. */
export type MarkTone = "yellow" | "blue" | "green" | "orange";

/** What an idea can be on: one of the marks, or plain paper. */
export const IDEA_TONES: (MarkTone | "neutral")[] = [
  "yellow",
  "blue",
  "green",
  "orange",
  "neutral",
];

/**
 * The literal each mark resolves to when a Whiteboard is read outside AML: `--aml-mark-*` as
 * `tokens.css` has them, for Paper and for Ink. A mark is a background, and the text on it
 * is the reader's ink, so — unlike a shape's tone — it has to follow the reader's light/dark
 * setting or the words would stop being legible. `pnpm contrast` holds every pair to 4.5:1,
 * and `model.test.ts` holds these to the tokens.
 */
export const MARK_HEX: Record<MarkTone, { paper: string; ink: string }> = {
  yellow: { paper: "#ffe9a8", ink: "#6a5a1e" },
  blue: { paper: "#cfe4fb", ink: "#234a63" },
  green: { paper: "#cfeacd", ink: "#2a5236" },
  orange: { paper: "#ffdcb5", ink: "#6b4620" },
};

/**
 * What a node on a Whiteboard can be besides a shape (WP-7.7): an **idea**, a card of text
 * that exists only there. It is not in `KINDS` because it is not a shape the diagram editor
 * offers; an AML that has never heard of it reads the unknown kind as a `note`.
 */
export type BoardKind = NodeKind | "idea";

export interface DiagramNode {
  id: string;
  kind: BoardKind;
  /** Top-left corner and size, in diagram units (which are CSS px at zoom 1). */
  x: number;
  y: number;
  w: number;
  h: number;
  tone: Tone;
  text: string;
  /**
   * The Note this card stands for, as a path relative to the Project folder (WP-7.7). With
   * one, `text`, `sub`, `meta`, `icon` and `tone` are what the Note said the last time the
   * file was saved — the Note is the truth, and these are what the picture shows without AML.
   */
  ref?: string;
  /** The Note's synopsis, as baked. */
  sub?: string;
  /** The small line under it, as baked: a document's status, a story-bible Note's Type. */
  meta?: string;
  /** How the card is drawn: a document's card, or the pill a story-bible Note gets. */
  face?: "bible";
  /** The Type's icon, as baked, for a story-bible Note that has one. */
  icon?: string;
}

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  tone: Tone;
  /** Drawn in a gap in the middle of the line. `+` and `-` are how a causal loop reads. */
  label: string;
}

/** A container drawn behind everything: the "big circle" around a family, a cell, a system. */
export interface DiagramGroup {
  id: string;
  shape: GroupShape;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: Tone;
  text: string;
}

export interface Diagram {
  /**
   * The page: the exported SVG's viewBox, and what compile lays out against. Its corner is
   * part of it because a drawing grows whichever way you take it — a page pinned to the
   * origin would cut off anything put to the left of or above where you started.
   */
  x: number;
  y: number;
  width: number;
  height: number;
  groups: DiagramGroup[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /**
   * Set for a Whiteboard (WP-7.7): a file of its own with no page, rather than a note's
   * diagram. Absent — not `false` — on a diagram, so nothing about one changes.
   */
  board?: true;
}

/** Where a new thing lands and how far a drag or a nudge moves: a small grid, so drawings stay tidy. */
export const GRID = 4;

export function emptyDiagram(): Diagram {
  return { x: 0, y: 0, width: 720, height: 520, groups: [], nodes: [], edges: [] };
}

/** A Whiteboard with nothing on it. Its page is never drawn: `extent` decides it on save. */
export function emptyBoard(): Diagram {
  return { ...emptyDiagram(), board: true };
}

export type Family = "Basics" | "People" | "Mind" | "World";

/** The order the palette lists them in: the plain card first, the specialist sets after. */
export const FAMILIES: Family[] = ["Basics", "People", "Mind", "World"];

interface KindInfo {
  label: string;
  /** What the palette groups it under. */
  family: Family;
  w: number;
  h: number;
  tone: Tone;
  /** The word that goes in a new one of these, so a fresh node is never a blank box. */
  placeholder: string;
}

/**
 * The symbol set. Sizes are defaults for a new node — everything is resizable afterwards.
 *
 * The People row is the genogram vocabulary (an individual, the index person, a household,
 * an institution); Mind is the formulation vocabulary (the four boxes of a hot-cross-bun);
 * World is what acts on a person from outside, which is where an influence diagram lives.
 * The card comes before all of them and belongs to none: it says nothing about what is
 * written on it, which is what a plot beat, a quest step or a loose thought needs.
 */
export const KINDS: Record<NodeKind, KindInfo> = {
  card: { label: "Card", family: "Basics", w: 168, h: 76, tone: "neutral", placeholder: "Card" },
  person: { label: "Person", family: "People", w: 96, h: 96, tone: "teal", placeholder: "Person" },
  self: { label: "Subject", family: "People", w: 96, h: 96, tone: "teal", placeholder: "Subject" },
  people: { label: "Group", family: "People", w: 128, h: 88, tone: "teal", placeholder: "Group" },
  institution: {
    label: "Institution",
    family: "People",
    w: 148,
    h: 76,
    tone: "slate",
    placeholder: "Institution",
  },
  belief: { label: "Belief", family: "Mind", w: 156, h: 72, tone: "purple", placeholder: "Belief" },
  feeling: {
    label: "Feeling",
    family: "Mind",
    w: 144,
    h: 76,
    tone: "salmon",
    placeholder: "Feeling",
  },
  behaviour: {
    label: "Behaviour",
    family: "Mind",
    w: 156,
    h: 68,
    tone: "green",
    placeholder: "Behaviour",
  },
  body: { label: "Body", family: "Mind", w: 140, h: 48, tone: "rust", placeholder: "Sensation" },
  event: { label: "Event", family: "World", w: 148, h: 86, tone: "amber", placeholder: "Event" },
  channel: {
    label: "Channel",
    family: "World",
    w: 156,
    h: 64,
    tone: "blue",
    placeholder: "Channel",
  },
  message: {
    label: "Message",
    family: "World",
    w: 156,
    h: 68,
    tone: "magenta",
    placeholder: "Narrative",
  },
  outcome: {
    label: "Outcome",
    family: "World",
    w: 156,
    h: 68,
    tone: "sea",
    placeholder: "Outcome",
  },
  note: { label: "Note", family: "World", w: 168, h: 44, tone: "neutral", placeholder: "Note" },
};

/** An idea as it starts: the width of a card, one line tall, on the first of the marks. */
export const IDEA: { w: number; h: number; tone: MarkTone } = { w: 168, h: 40, tone: "yellow" };

/** A Note's card as it starts; its height follows what it has to show (`shapes.ts::fittedSize`). */
export const NOTE_CARD = { w: 188, h: 44 };

/** The defaults for any kind a node can be, a shape or an idea. */
export function kindInfo(kind: BoardKind): { w: number; h: number; tone: Tone } {
  return kind === "idea" ? IDEA : KINDS[kind];
}

/**
 * `leads` and `directed` are drawn alike and mean different things: one says only that this
 * comes before that, the other claims an influence. A new link is the one that claims least.
 */
export const EDGE_LABELS: Record<EdgeKind, string> = {
  leads: "Leads to",
  directed: "Influences",
  mutual: "Both ways",
  inhibits: "Suppresses",
  weak: "Tenuous",
  flow: "Transmits",
  close: "Close",
  conflict: "Conflict",
  cutoff: "Cut off",
  plain: "Line",
};

/** Ids are short and stable; only uniqueness inside one diagram matters. */
export function nextId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let i = 1; ; i += 1) {
    const id = `${prefix}${i}`;
    if (!used.has(id)) return id;
  }
}

export function addNode(d: Diagram, kind: NodeKind, x: number, y: number): [Diagram, string] {
  const info = KINDS[kind];
  const id = nextId(
    "n",
    d.nodes.map((n) => n.id),
  );
  const node: DiagramNode = {
    id,
    kind,
    // Placed by its centre: you point at where you want the thing, not at its corner.
    x: Math.round(x - info.w / 2),
    y: Math.round(y - info.h / 2),
    w: info.w,
    h: info.h,
    tone: info.tone,
    text: info.placeholder,
  };
  return [{ ...d, nodes: [...d.nodes, node] }, id];
}

/**
 * An idea, set down with its top-left corner at `at`: unlike a shape it is placed where its
 * text will start, because the next one goes under it or beside it and they should line up.
 */
export function addIdea(
  d: Diagram,
  text: string,
  at: { x: number; y: number },
  tone: MarkTone | "neutral" = IDEA.tone,
): [Diagram, string] {
  const id = nextId(
    "n",
    d.nodes.map((n) => n.id),
  );
  const node: DiagramNode = {
    id,
    kind: "idea",
    x: Math.round(at.x),
    y: Math.round(at.y),
    w: IDEA.w,
    h: IDEA.h,
    tone,
    text,
  };
  return [{ ...d, nodes: [...d.nodes, node] }, id];
}

export function addGroup(d: Diagram, shape: GroupShape, x: number, y: number): [Diagram, string] {
  const id = nextId(
    "g",
    d.groups.map((g) => g.id),
  );
  const w = shape === "circle" ? 300 : 320;
  const h = shape === "circle" ? 300 : 220;
  const group: DiagramGroup = {
    id,
    shape,
    x: Math.round(x - w / 2),
    y: Math.round(y - h / 2),
    w,
    h,
    tone: "slate",
    text: "Group",
  };
  // Groups are drawn behind, biggest first, so a small one inside a big one stays visible.
  const groups = [...d.groups, group].sort((a, b) => b.w * b.h - a.w * a.h);
  return [{ ...d, groups }, id];
}

export function connect(d: Diagram, from: string, to: string, kind: EdgeKind = "leads"): Diagram {
  if (from === to) return d;
  const id = nextId(
    "e",
    d.edges.map((e) => e.id),
  );
  return { ...d, edges: [...d.edges, { id, from, to, kind, tone: "neutral", label: "" }] };
}

/** Removing a node takes its edges with it: an edge to nothing is not a drawing, it is a bug. */
export function removeNode(d: Diagram, id: string): Diagram {
  return {
    ...d,
    nodes: d.nodes.filter((n) => n.id !== id),
    edges: d.edges.filter((e) => e.from !== id && e.to !== id),
  };
}

export function centre(n: { x: number; y: number; w: number; h: number }): {
  x: number;
  y: number;
} {
  return { x: n.x + n.w / 2, y: n.y + n.h / 2 };
}

export function contains(
  box: { x: number; y: number; w: number; h: number },
  p: { x: number; y: number },
): boolean {
  return p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
}

/** Which nodes a group holds, by their centres — a group is a place, not a list. */
export function membersOf(d: Diagram, group: DiagramGroup): DiagramNode[] {
  return d.nodes.filter((n) => contains(group, centre(n)));
}

/**
 * Where the line between two nodes should stop: on the boundary of the shape rather than at
 * its centre, so an arrowhead touches the box instead of hiding under it.
 *
 * Circles and ellipses get the real intersection; everything else is treated as its bounding
 * rectangle, which is exact for the rectangles and close enough for a diamond to look right.
 */
export function anchor(
  node: DiagramNode,
  towards: { x: number; y: number },
): {
  x: number;
  y: number;
} {
  const c = centre(node);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const rx = node.w / 2;
  const ry = node.h / 2;
  const round = node.kind === "person" || node.kind === "self" || node.kind === "feeling";
  if (round) {
    const t = 1 / Math.hypot(dx / rx, dy / ry);
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  const t = Math.min(rx / Math.abs(dx || 1e-6), ry / Math.abs(dy || 1e-6));
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box round every shape and group, or `null` when nothing is drawn yet. */
export function contentBox(d: Diagram): Box | null {
  const items = [...d.nodes, ...d.groups];
  if (items.length === 0) return null;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    left = Math.min(left, item.x);
    top = Math.min(top, item.y);
    right = Math.max(right, item.x + item.w);
    bottom = Math.max(bottom, item.y + item.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * The smallest page holding everything, with room to breathe on all four sides. Used by
 * "Fit to drawing". A drawing smaller than the least page sits in the middle of it.
 */
export function extent(
  d: Diagram,
  margin = 32,
): { x: number; y: number; width: number; height: number } {
  const box = contentBox(d);
  if (!box) return { x: 0, y: 0, width: 320, height: 240 };
  const width = Math.max(320, Math.ceil(box.w + margin * 2));
  const height = Math.max(240, Math.ceil(box.h + margin * 2));
  return {
    x: Math.floor(box.x - (width - box.w) / 2),
    y: Math.floor(box.y - (height - box.h) / 2),
    width,
    height,
  };
}

/**
 * The diagram with its page grown to hold everything on it.
 *
 * This is what is drawn as the page and what is written to the file, so nothing you placed can
 * be cut off by an edge you were not looking at. It only ever grows, and only on the sides that
 * are overrun: a drawing that already fits comes back untouched — the same object — which is
 * what keeps a file saved before pages could grow leftwards byte-for-byte what it was.
 */
export function framed(d: Diagram, margin = 32): Diagram {
  const box = contentBox(d);
  if (!box) return d;
  const left = box.x < d.x ? Math.floor(box.x - margin) : d.x;
  const top = box.y < d.y ? Math.floor(box.y - margin) : d.y;
  const right = box.x + box.w > d.x + d.width ? Math.ceil(box.x + box.w + margin) : d.x + d.width;
  const bottom =
    box.y + box.h > d.y + d.height ? Math.ceil(box.y + box.h + margin) : d.y + d.height;
  if (left === d.x && top === d.y && right === d.x + d.width && bottom === d.y + d.height) {
    return d;
  }
  return { ...d, x: left, y: top, width: right - left, height: bottom - top };
}
