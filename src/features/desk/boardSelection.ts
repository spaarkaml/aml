import type { Diagram, DiagramNode } from "@/features/diagram/model";
import type { Selection } from "@/features/diagram/selection";
import { boardRef, noteRef, parseRef, type Ref } from "./selection";

/**
 * The Desk's selection and the Whiteboard's, which are one (WP-5.12 A).
 *
 * The stage selects by the ids of its own drawing; the Desk selects by reference, so that a
 * Note is the same thing in every lens. These two functions are the whole of the translation,
 * and they are pure so that it can be tested without a stage: a card that stands for a Note is
 * `note:<path>`, and everything else on a Whiteboard is named by the file and its id.
 *
 * `project` is the Folio-relative folder of the Project the Whiteboard belongs to, which is
 * what a card's `ref` is relative to.
 */

/** The reference a card stands for: its Note's, or the idea it is. */
export function nodeRef(node: DiagramNode, project: string, whiteboard: string): Ref {
  return node.ref !== undefined
    ? noteRef(`${project}/${node.ref}`)
    : boardRef("idea", whiteboard, node.id);
}

/** What the stage has selected, as the Desk names it. Order is kept: the last is the cursor. */
export function refsOf(
  doc: Diagram,
  project: string,
  whiteboard: string,
  selection: Selection,
): Ref[] {
  const out: Ref[] = [];
  for (const item of selection) {
    if (item.kind === "node") {
      const node = doc.nodes.find((n) => n.id === item.id);
      if (node) out.push(nodeRef(node, project, whiteboard));
    } else if (item.kind === "edge") {
      if (doc.edges.some((e) => e.id === item.id)) {
        out.push(boardRef("link", whiteboard, item.id));
      }
    } else if (doc.groups.some((g) => g.id === item.id)) {
      out.push(boardRef("frame", whiteboard, item.id));
    }
  }
  return out;
}

/**
 * What the stage should have selected for the Desk's `refs`: the cards of the Notes among
 * them that have a card here, and the ideas, links and frames that are on this Whiteboard.
 * Anything else — a Thread, a Note with no card, a thing on another Whiteboard — is the
 * Desk's alone and the stage simply has nothing to show for it.
 */
export function selectionOf(
  doc: Diagram,
  project: string,
  whiteboard: string,
  refs: Ref[],
): Selection {
  const out: Selection = [];
  for (const ref of refs) {
    const s = parseRef(ref);
    if (s?.kind === "note") {
      const node = doc.nodes.find((n) => n.ref !== undefined && `${project}/${n.ref}` === s.path);
      if (node) out.push({ kind: "node", id: node.id });
    } else if (s?.kind === "idea" && s.whiteboard === whiteboard) {
      if (doc.nodes.some((n) => n.id === s.id && n.ref === undefined)) {
        out.push({ kind: "node", id: s.id });
      }
    } else if (s?.kind === "link" && s.whiteboard === whiteboard) {
      if (doc.edges.some((e) => e.id === s.id)) out.push({ kind: "edge", id: s.id });
    } else if (s?.kind === "frame" && s.whiteboard === whiteboard) {
      if (doc.groups.some((g) => g.id === s.id)) out.push({ kind: "group", id: s.id });
    }
  }
  return out;
}

/** The same selection, as the same ids in the same order. */
export function sameSelection(a: Selection, b: Selection): boolean {
  return a.length === b.length && a.every((it, i) => it.kind === b[i]?.kind && it.id === b[i]?.id);
}

/**
 * The card a new idea is placed against: the last thing selected that has a card on this
 * Whiteboard, a Note's or an idea. Selected Notes with no card here do not count — there is
 * nothing to put an idea under.
 */
export function anchorOf(
  doc: Diagram,
  project: string,
  whiteboard: string,
  refs: Ref[],
): DiagramNode | undefined {
  const picked = selectionOf(doc, project, whiteboard, refs).filter((it) => it.kind === "node");
  const last = picked[picked.length - 1];
  return last ? doc.nodes.find((n) => n.id === last.id) : undefined;
}
