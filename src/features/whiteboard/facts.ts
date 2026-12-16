/**
 * What a Note says about itself, for the card that stands for it on a Whiteboard (WP-7.7).
 *
 * A Note's card is not a copy of the Note. While AML is open it shows what the Note says now —
 * its title, synopsis and status, or its Type — and when the Whiteboard is saved that is
 * written into the picture, so the `.svg` reads the same in a browser. `bake` is that
 * step, and it is the only place a card's text comes from: nothing here is ever typed.
 */

import type { Diagram, DiagramNode, Tone } from "@/features/diagram/model";
import { TONE_HEX } from "@/features/diagram/model";
import { colourScale, valuesOf } from "@/features/project/project";
import type { NoteType, Project, TreeNode } from "@/ipc";
import { noteTitle } from "@/lib/paths";

export interface NoteFact {
  title: string;
  /** A document's synopsis. */
  sub: string;
  /** The small line: a document's status, a story-bible Note's Type. */
  meta: string;
  /** The status's colour, or the Type's, as the nearest of the drawing's own tones. */
  tone: Tone;
  bible: boolean;
  /** A story-bible Note's Type's icon, when it has one. */
  icon: string;
}

/** Every Note a card can stand for, by its path relative to the Project folder. */
export type Facts = ReadonlyMap<string, NoteFact>;

const BY_HEX = new Map(
  (Object.keys(TONE_HEX) as (keyof typeof TONE_HEX)[]).map((name) => [TONE_HEX[name], name]),
);

/** The tone that is this colour. The Corkboard's colours are the drawing's tones, by design. */
export function toneOf(hex: string | null | undefined): Tone {
  return (hex && BY_HEX.get(hex.toLowerCase())) || "neutral";
}

function notesUnder(node: TreeNode | undefined, out: TreeNode[] = []): TreeNode[] {
  for (const child of node?.children ?? []) {
    if (child.kind === "note") out.push(child);
    else if (child.kind === "folder") notesUnder(child, out);
  }
  return out;
}

function findFolder(tree: TreeNode[], path: string): TreeNode | undefined {
  for (const node of tree) {
    if (node.path === path) return node;
    if (node.kind === "folder" && path.startsWith(`${node.path}/`)) {
      return findFolder(node.children, path);
    }
  }
  return undefined;
}

/**
 * The facts for one Project: its documents from the Binder, and its story-bible Notes from
 * the folder the manifest names. A document's colour is its status's colour on the Corkboard.
 */
export function factsOf(
  project: Project,
  tree: TreeNode[],
  types: {
    byNote: Record<string, string>;
    find: (id: string | null | undefined) => NoteType | null;
  },
): Facts {
  const facts = new Map<string, NoteFact>();
  const scale = colourScale(valuesOf(project, "status"));
  for (const item of project.binder) {
    if (item.kind !== "note") continue;
    const status = item.status.trim();
    facts.set(item.rel, {
      title: item.name,
      sub: item.synopsis.trim(),
      meta: status,
      tone: toneOf(scale.get(status)),
      bible: false,
      icon: "",
    });
  }
  if (project.bible) {
    for (const note of notesUnder(findFolder(tree, project.bible))) {
      // A Note made a moment ago is in its Type's folder before the index has read it.
      const folder = note.path.slice(project.bible.length + 1).split("/")[0];
      const type = types.find(types.byNote[note.path]) ?? types.find(folder);
      facts.set(note.path.slice(project.path.length + 1), {
        title: noteTitle(note.path),
        sub: "",
        meta: type?.name ?? "",
        tone: toneOf(type?.colour),
        bible: true,
        icon: type?.icon ?? "",
      });
    }
  }
  return facts;
}

/** One card as its Note has it now; the same object when it already is. */
function baked(node: DiagramNode, fact: NoteFact): DiagramNode {
  const same =
    node.text === fact.title &&
    (node.sub ?? "") === fact.sub &&
    (node.meta ?? "") === fact.meta &&
    node.tone === fact.tone &&
    (node.face === "bible") === fact.bible &&
    (node.icon ?? "") === fact.icon;
  if (same) return node;
  const next: DiagramNode = {
    id: node.id,
    kind: node.kind,
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
    tone: fact.tone,
    text: fact.title,
  };
  if (node.ref !== undefined) next.ref = node.ref;
  if (fact.sub) next.sub = fact.sub;
  if (fact.meta) next.meta = fact.meta;
  if (fact.bible) next.face = "bible";
  if (fact.icon) next.icon = fact.icon;
  return next;
}

/**
 * The Whiteboard with every Note card saying what its Note says.
 *
 * A card whose Note is not among the facts keeps what it was last given: the Note may be
 * gone, or simply not read yet, and either way its last known text is the best there is. The
 * same object comes back when nothing changed, because "unsaved" is asked by identity.
 */
export function bake(d: Diagram, facts: Facts | null): Diagram {
  if (!facts) return d;
  let changed = false;
  const nodes = d.nodes.map((n) => {
    const fact = n.ref === undefined ? undefined : facts.get(n.ref);
    if (!fact) return n;
    const next = baked(n, fact);
    if (next !== n) changed = true;
    return next;
  });
  return changed ? { ...d, nodes } : d;
}

/** The cards whose Note cannot be found. Nothing is missing while the facts are unknown. */
export function missingOf(d: Diagram, facts: Facts | null): Set<string> {
  const out = new Set<string>();
  if (!facts) return out;
  for (const n of d.nodes) {
    if (n.ref !== undefined && !facts.has(n.ref)) out.add(n.id);
  }
  return out;
}
