/**
 * What is selected in the diagram editor, and what can be done to several things at once.
 *
 * A selection is a list rather than one thing so that a scene's worth of cards can be moved,
 * copied or cleared away together. Everything here is pure: the store and the stage decide
 * *when*, these decide *what the document becomes*.
 */

import {
  type Box,
  centre,
  contains,
  type Diagram,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  nextId,
} from "./model";

export interface Selected {
  kind: "node" | "edge" | "group";
  id: string;
}

export type Selection = Selected[];

export function isSelected(selection: Selection, item: Selected): boolean {
  return selection.some((it) => it.kind === item.kind && it.id === item.id);
}

/** Shift-click: adds the thing if it is not selected and takes it out if it is. */
export function toggle(selection: Selection, item: Selected): Selection {
  return isSelected(selection, item)
    ? selection.filter((it) => !(it.kind === item.kind && it.id === item.id))
    : [...selection, item];
}

/** The selection without anything the document no longer has — after an undo, say. */
export function prune(d: Diagram, selection: Selection): Selection {
  const alive = (it: Selected) => {
    if (it.kind === "node") return d.nodes.some((n) => n.id === it.id);
    if (it.kind === "edge") return d.edges.some((e) => e.id === it.id);
    return d.groups.some((g) => g.id === it.id);
  };
  const kept = selection.filter(alive);
  return kept.length === selection.length ? selection : kept;
}

/** The one selected thing of this kind, when it is the only thing selected. */
export function only(selection: Selection, kind: Selected["kind"]): string | null {
  const first = selection[0];
  return selection.length === 1 && first?.kind === kind ? first.id : null;
}

export interface Movable {
  nodes: Set<string>;
  groups: Set<string>;
}

/**
 * What moves when the selection moves: the selected shapes and groups, and whatever is
 * standing in a selected group — moving a group moves what it holds, however it was picked.
 * Links are not in it; they follow their ends.
 */
export function movable(d: Diagram, selection: Selection): Movable {
  const nodes = new Set<string>();
  const groups = new Set<string>();
  for (const it of selection) {
    if (it.kind === "node") nodes.add(it.id);
    if (it.kind === "group") groups.add(it.id);
  }
  for (const g of d.groups) {
    if (!groups.has(g.id)) continue;
    for (const n of d.nodes) if (contains(g, centre(n))) nodes.add(n.id);
  }
  return { nodes, groups };
}

/** The document with those things shifted. Nothing to shift gives back the same document. */
export function translate(d: Diagram, what: Movable, dx: number, dy: number): Diagram {
  if ((dx === 0 && dy === 0) || (what.nodes.size === 0 && what.groups.size === 0)) return d;
  return {
    ...d,
    nodes: d.nodes.map((n) => (what.nodes.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
    groups: d.groups.map((g) => (what.groups.has(g.id) ? { ...g, x: g.x + dx, y: g.y + dy } : g)),
  };
}

/**
 * The document without the selection. A shape takes its links with it, as it does when it is
 * deleted alone; a group goes without what was standing in it, because deleting the circle
 * round a family is not deleting the family.
 */
export function removeAll(d: Diagram, selection: Selection): Diagram {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  const groups = new Set<string>();
  for (const it of selection) {
    if (it.kind === "node") nodes.add(it.id);
    else if (it.kind === "edge") edges.add(it.id);
    else groups.add(it.id);
  }
  const next = {
    ...d,
    nodes: d.nodes.filter((n) => !nodes.has(n.id)),
    edges: d.edges.filter((e) => !edges.has(e.id) && !nodes.has(e.from) && !nodes.has(e.to)),
    groups: d.groups.filter((g) => !groups.has(g.id)),
  };
  const unchanged =
    next.nodes.length === d.nodes.length &&
    next.edges.length === d.edges.length &&
    next.groups.length === d.groups.length;
  return unchanged ? d : next;
}

/**
 * A copy of the selection, set down a little to one side, and the copy as the new selection.
 *
 * A link is copied when both its ends are — a copied pair of shapes stays a pair — and never
 * otherwise: half a link would have to join a copy to an original, which nobody asked for.
 * A group is copied with what stands in it, for the reason it moves with it.
 */
export function duplicate(d: Diagram, selection: Selection, offset = 24): [Diagram, Selection] {
  const what = movable(d, selection);
  if (what.nodes.size === 0 && what.groups.size === 0) return [d, selection];

  const nodeIds = d.nodes.map((n) => n.id);
  const twin = new Map<string, string>();
  const nodes: DiagramNode[] = [];
  for (const n of d.nodes) {
    if (!what.nodes.has(n.id)) continue;
    const id = nextId("n", nodeIds);
    nodeIds.push(id);
    twin.set(n.id, id);
    nodes.push({ ...n, id, x: n.x + offset, y: n.y + offset });
  }

  const groupIds = d.groups.map((g) => g.id);
  const groups: DiagramGroup[] = [];
  for (const g of d.groups) {
    if (!what.groups.has(g.id)) continue;
    const id = nextId("g", groupIds);
    groupIds.push(id);
    groups.push({ ...g, id, x: g.x + offset, y: g.y + offset });
  }

  const edgeIds = d.edges.map((e) => e.id);
  const edges: DiagramEdge[] = [];
  for (const e of d.edges) {
    const from = twin.get(e.from);
    const to = twin.get(e.to);
    if (!from || !to) continue;
    const id = nextId("e", edgeIds);
    edgeIds.push(id);
    edges.push({ ...e, id, from, to });
  }

  const next: Diagram = {
    ...d,
    nodes: [...d.nodes, ...nodes],
    edges: [...d.edges, ...edges],
    // The same order `addGroup` keeps: biggest first, so a small group stays visible in a big one.
    groups: [...d.groups, ...groups].sort((a, b) => b.w * b.h - a.w * a.h),
  };
  const copies: Selection = [
    ...groups.map((g) => ({ kind: "group" as const, id: g.id })),
    ...nodes.map((n) => ({ kind: "node" as const, id: n.id })),
  ];
  return [next, copies];
}

/** The box between two corners, whichever way round they were dragged. */
export function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

function holds(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/**
 * What a marquee takes. A shape is taken as soon as the marquee touches it; a group only when
 * the marquee goes all the way round it — otherwise every marquee drawn inside a group, which
 * is where most of them are drawn, would pick up the group as well. Links are left out: they
 * go wherever their ends go.
 */
export function within(d: Diagram, box: Box): Selection {
  return [
    ...d.groups.filter((g) => holds(box, g)).map((g) => ({ kind: "group" as const, id: g.id })),
    ...d.nodes.filter((n) => overlaps(box, n)).map((n) => ({ kind: "node" as const, id: n.id })),
  ];
}

/** Two selections as one, with nothing in it twice. */
export function union(a: Selection, b: Selection): Selection {
  return [...a, ...b.filter((it) => !isSelected(a, it))];
}
