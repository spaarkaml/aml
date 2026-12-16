import type { BinderItem, Project } from "@/ipc";

/**
 * Everything the Binder, the Corkboard and the dashboard work out from a Project, kept apart
 * from the components so every number on screen has a test (WP-5.1 – 5.3, 5.8).
 *
 * A Project's shape is the folder's: a part is a folder, a document is a note. The manifest
 * only ever says what order they are in and what a compile leaves out, so everything here is
 * derived from the Binder that Rust has already reconciled against the disk.
 */

/**
 * Card colours: the Bounding palette (ADR-010) and eight more in the same register.
 *
 * Six was too few. A manuscript with five statuses had better-than-even odds of two of them
 * landing on the same colour, and a key with one colour against two words is worse than no
 * colour at all. These are spaced around the wheel and kept to a middle lightness so each one
 * reads as itself on the page and in Ink.
 */
export const CARD_COLOURS = [
  "#006078", // teal — AML's own
  "#e37c78", // salmon
  "#7a5c9e", // purple
  "#4c8b5a", // green
  "#c08a2e", // amber
  "#2f6fb3", // blue
  "#b0447a", // magenta
  "#3f9b8e", // sea green
  "#b5562f", // rust
  "#7d8b2f", // olive
  "#82bac4", // pale cyan
  "#6d7b8c", // slate
] as const;

/** Where a value starts looking for a colour. Stable for ever: it is only its own letters. */
function colourIndex(value: string): number {
  let hash = 0;
  for (const ch of value) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return hash % CARD_COLOURS.length;
}

/**
 * A stable colour for a free-text label or status, chosen by the word alone.
 *
 * Use `colourScale` wherever the whole set of values is known — this one cannot see the other
 * values, so it cannot promise that two of them differ.
 */
export function cardColour(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  return CARD_COLOURS[colourIndex(v)] ?? null;
}

/**
 * Colours for a whole set of values, with no two the same while the palette lasts.
 *
 * Each value starts at the colour its own letters choose — so a word usually keeps the colour
 * it has always had — and takes the next free one if that is spoken for. Values are sorted
 * first, so the answer depends on *which* words are in the Project and never on the order the
 * documents happen to be in: the same Project gives the same key on both machines.
 */
export function colourScale(values: Iterable<string>): Map<string, string> {
  const unique = [...new Set([...values].map((v) => v.trim()).filter((v) => v.length > 0))].sort(
    (a, b) => a.localeCompare(b),
  );
  const taken = new Set<string>();
  const scale = new Map<string, string>();
  for (const value of unique) {
    const start = colourIndex(value.toLowerCase());
    let chosen = CARD_COLOURS[start] as string;
    for (let step = 0; step < CARD_COLOURS.length; step++) {
      const candidate = CARD_COLOURS[(start + step) % CARD_COLOURS.length] as string;
      if (!taken.has(candidate)) {
        chosen = candidate;
        break;
      }
    }
    // More values than colours: the extras go back to sharing, which is still better than
    // refusing to colour them at all.
    taken.add(chosen);
    scale.set(value, chosen);
  }
  return scale;
}

export function parentRel(rel: string): string {
  const i = rel.lastIndexOf("/");
  return i === -1 ? "" : rel.slice(0, i);
}

export function isWithinRel(rel: string, ancestor: string): boolean {
  return ancestor !== "" && (rel === ancestor || rel.startsWith(`${ancestor}/`));
}

/** What documents in no part are headed, on every screen that groups by part. */
export const LOOSE = "Not in a part";
/** The same in a Project with no parts at all, where "not in a part" would be every one. */
export const ALL_LOOSE = "Documents";

export interface Group {
  /** The part this group is under, or null for documents at the top of the Project. */
  part: BinderItem | null;
  /** Its heading: the part's name, or what documents in no part are called. */
  name: string;
  items: BinderItem[];
  words: number;
}

/**
 * The Binder as parts with their documents. A part's group holds every document under it,
 * however deeply — a sub-part is still that part's words. Documents at the top of the
 * Project that stand next to each other share a group, wherever in the book they are: before
 * the first part, between two, or after the last.
 */
export function groupsOf(project: Project | null): Group[] {
  if (!project) return [];
  const loose = project.binder.some((i) => i.kind === "folder" && i.depth === 0)
    ? LOOSE
    : ALL_LOOSE;
  const groups: Group[] = [];
  let current: Group | null = null;
  for (const item of project.binder) {
    if (item.kind === "folder" && item.depth === 0) {
      current = { part: item, name: item.name, items: [], words: 0 };
      groups.push(current);
      continue;
    }
    if (item.depth === 0) {
      // A document at the top of the Project belongs to no part.
      if (!current || current.part !== null) {
        current = { part: null, name: loose, items: [], words: 0 };
        groups.push(current);
      }
    }
    if (item.kind !== "note") continue;
    if (!current) {
      current = { part: null, name: loose, items: [], words: 0 };
      groups.push(current);
    }
    current.items.push(item);
    current.words += item.words;
  }
  return groups;
}

/**
 * The labels, or the statuses, already in use in the Project: each once, in alphabetical
 * order. They are free text, so the only vocabulary there is is the one already typed — and
 * offering it back is what keeps "drafting" from becoming "Drafting" and "draft" as well.
 */
export function valuesOf(project: Project | null, key: "label" | "status"): string[] {
  const seen = new Map<string, string>();
  for (const item of project?.binder ?? []) {
    if (item.kind !== "note") continue;
    const value = item[key].trim();
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export interface ProjectStats {
  documents: number;
  parts: number;
  words: number;
  /** Words in the documents a compile would include. */
  includedWords: number;
  excluded: number;
}

export function statsOf(project: Project | null): ProjectStats {
  const stats: ProjectStats = { documents: 0, parts: 0, words: 0, includedWords: 0, excluded: 0 };
  for (const item of project?.binder ?? []) {
    if (item.kind === "folder") {
      stats.parts += 1;
      continue;
    }
    if (item.kind !== "note") continue;
    stats.documents += 1;
    stats.words += item.words;
    if (item.include) stats.includedWords += item.words;
    else stats.excluded += 1;
  }
  return stats;
}

export interface StatusCount {
  status: string;
  documents: number;
  words: number;
}

/** Documents by status, most words first; the ones with no status last, as "No status". */
export function statusesOf(project: Project | null): StatusCount[] {
  const by = new Map<string, StatusCount>();
  for (const item of project?.binder ?? []) {
    if (item.kind !== "note") continue;
    const status = item.status.trim();
    const row = by.get(status) ?? { status, documents: 0, words: 0 };
    row.documents += 1;
    row.words += item.words;
    by.set(status, row);
  }
  return [...by.values()].sort((a, b) =>
    a.status === ""
      ? 1
      : b.status === ""
        ? -1
        : b.words - a.words || a.status.localeCompare(b.status),
  );
}

export interface DropPlan {
  /** Folio-relative move, when the item changes parent. */
  move: { from: string; to: string } | null;
  /** The whole Binder, project-relative, in its new order. */
  order: string[];
}

/**
 * What dropping `from` above or below `to` means. Reordering inside a part is a manifest
 * change; dragging into another part is a file move as well, because the Binder's structure
 * *is* the folder's — there is no second truth to keep in step.
 * Null when the drop would do nothing, or would put a part inside itself.
 */
export function dropPlan(
  project: Project,
  from: string,
  to: string,
  before: boolean,
): DropPlan | null {
  if (from === to || isWithinRel(to, from)) return null;
  const source = project.binder.find((i) => i.rel === from);
  const target = project.binder.find((i) => i.rel === to);
  if (!source || !target) return null;

  const parent = parentRel(to);
  const moves = parentRel(from) !== parent;
  const name = from.slice(from.lastIndexOf("/") + 1);
  const rel = moves ? (parent ? `${parent}/${name}` : name) : from;
  if (moves && project.binder.some((i) => i.rel === rel)) return null; // name already taken

  const order = project.binder.map((i) => i.rel).filter((r) => r !== from && !isWithinRel(r, from));
  const at = order.indexOf(to);
  if (at === -1) return null;
  order.splice(before ? at : at + 1, 0, rel);

  return {
    move: moves ? { from: source.path, to: `${project.path}/${rel}` } : null,
    order,
  };
}

/**
 * What dropping `from` onto the part `folder` means: the file moves into it and takes its
 * place at the end of it. A part cannot be dropped into itself or into its own children.
 */
export function nestPlan(project: Project, from: string, folder: string): DropPlan | null {
  if (from === folder || isWithinRel(folder, from)) return null;
  const source = project.binder.find((i) => i.rel === from);
  const part = project.binder.find((i) => i.rel === folder && i.kind === "folder");
  if (!source || !part) return null;
  if (parentRel(from) === folder) return null;

  const name = from.slice(from.lastIndexOf("/") + 1);
  const rel = `${folder}/${name}`;
  if (project.binder.some((i) => i.rel === rel)) return null;

  const order = project.binder.map((i) => i.rel).filter((r) => r !== from && !isWithinRel(r, from));
  // After the part's last descendant, which is where the eye expects an added document.
  let at = order.indexOf(folder);
  if (at === -1) return null;
  while (order[at + 1] !== undefined && isWithinRel(order[at + 1] as string, folder)) at += 1;
  order.splice(at + 1, 0, rel);

  return { move: { from: source.path, to: `${project.path}/${rel}` }, order };
}

/**
 * The Binder's order with a new item `rel` written into it where it was added, so that it
 * stays there. An item the manifest has never listed sorts by its name, after everything
 * that is listed: a card added at the end of a part would jump the first time it was
 * renamed, and again when anything else was dragged.
 *
 * In the part `parent` it goes after the last thing under that part. At the top of the
 * Project (`parent` empty) it goes at the end of the run of loose documents `anchor` stands
 * in — the group it was added to — or last of all when there is no such run.
 */
export function orderWith(
  project: Project,
  rel: string,
  parent: string,
  anchor?: string,
): string[] {
  const order = project.binder.map((i) => i.rel).filter((r) => r !== rel);
  let at = order.length - 1;
  if (parent) {
    const part = order.indexOf(parent);
    if (part !== -1) {
      at = part;
      while (order[at + 1] !== undefined && isWithinRel(order[at + 1] as string, parent)) at += 1;
    }
  } else if (anchor) {
    const items = project.binder.filter((i) => i.rel !== rel);
    let i = items.findIndex((item) => item.rel === anchor && item.depth === 0);
    if (i !== -1 && items[i]?.kind === "note") {
      while (items[i + 1]?.depth === 0 && items[i + 1]?.kind === "note") i += 1;
      at = i;
    }
  }
  order.splice(at + 1, 0, rel);
  return order;
}

/**
 * The Binder with a row for `path` (Folio-relative) in it, when that is something in the
 * Project the Binder has not re-read yet: a note made a moment ago, which is in the folder
 * before it is in the list. It is put at the end of its part, which is where a document the
 * manifest has never listed is most likely to be found once the Binder is read again.
 *
 * The same list comes back when there is nothing to add: the path is already a row, is not
 * under the Project, is in its story bible, or is in a part the Binder does not know.
 */
export function binderWith(project: Project, path: string): BinderItem[] {
  const binder = project.binder;
  if (!path.startsWith(`${project.path}/`) || binder.some((i) => i.path === path)) return binder;
  if (project.bible && (path === project.bible || path.startsWith(`${project.bible}/`))) {
    return binder;
  }
  const rel = path.slice(project.path.length + 1);
  const parent = parentRel(rel);
  const part = binder.find((i) => i.rel === parent && i.kind === "folder");
  if (parent && !part) return binder;
  const isNote = /\.md$/i.test(rel);
  const file = rel.slice(rel.lastIndexOf("/") + 1);
  const item: BinderItem = {
    path,
    rel,
    name: isNote ? file.replace(/\.md$/i, "") : file,
    kind: isNote ? "note" : "folder",
    depth: part ? part.depth + 1 : 0,
    include: part ? part.include : true,
    words: 0,
    synopsis: "",
    label: "",
    noteType: "",
    status: "",
    threads: [],
  };
  const at = parent
    ? binder.reduce((last, i, n) => (isWithinRel(i.rel, parent) ? n : last), -1)
    : binder.length - 1;
  return [...binder.slice(0, at + 1), item, ...binder.slice(at + 1)];
}

/**
 * Whether the Binder has a row for `path`, or will draw one for it (`binderWith`). Where the
 * Folio tree is beside the Binder (WP-5.12), this is which of the two a rename belongs to:
 * two name fields for one note would take the focus from each other, and each ends the
 * rename when it loses it.
 */
export function binderShows(project: Project, path: string): boolean {
  return (
    project.binder.some((i) => i.path === path) || binderWith(project, path) !== project.binder
  );
}

export interface RenamePlan {
  /** The whole Binder, project-relative, with the renamed item under its new path. */
  order: string[];
  /** Paths a compile was told to leave out that are now somewhere else. */
  excluded: Array<{ from: string; to: string }>;
}

/**
 * What renaming `from` to `to` (both project-relative) means for the manifest, which names
 * its documents by path: the renamed item — and, when it is a part, everything under it —
 * keeps its place in the order, and stays out of the compile if it was out. Without this a
 * renamed document becomes one the manifest has never heard of: it drops to the end of its
 * part, and goes back into the book.
 * Null when nothing in the Binder is at `from`.
 */
export function renamePlan(project: Project, from: string, to: string): RenamePlan | null {
  if (from === to || !project.binder.some((i) => i.rel === from)) return null;
  const moved = (rel: string) =>
    rel === from ? to : isWithinRel(rel, from) ? to + rel.slice(from.length) : rel;
  const included = new Map(project.binder.map((i) => [i.rel, i.include]));
  const excluded = project.binder
    // Only what is left out in its own right: a document under a part that is out is out
    // because the part is, and the part's own line is the one that moves.
    .filter(
      (i) => !i.include && isWithinRel(i.rel, from) && included.get(parentRel(i.rel)) !== false,
    )
    .map((i) => ({ from: i.rel, to: moved(i.rel) }));
  return { order: project.binder.map((i) => moved(i.rel)), excluded };
}

/** The Binder's documents, in order — what a compile would read. */
export function documentsOf(project: Project | null): BinderItem[] {
  return (project?.binder ?? []).filter((i) => i.kind === "note");
}

/**
 * The Binder's order after the documents `rels` (project-relative) each move one place
 * earlier (`-1`) or later (`1`) among the items that share their part — the ⌥-arrows on the
 * Corkboard and in the Outliner (WP-5.12). Null when nothing moved.
 *
 * Only inside the part: crossing into another would be a file move, and a key that quietly
 * moves files is not a key anyone presses twice. A part in the way is stepped over whole, and
 * a run of documents that are all selected moves as a run — each steps past the neighbour that
 * is not selected, none past another that is — so the selection keeps its own order.
 */
export function shiftOrder(project: Project, rels: string[], offset: -1 | 1): string[] | null {
  const chosen = new Set(
    rels.filter((rel) => project.binder.some((i) => i.rel === rel && i.kind === "note")),
  );
  const before = project.binder.map((i) => i.rel);
  let order = [...before];
  // The ones nearest the edge they are heading for go first, so none waits on another.
  const sequence = offset < 0 ? before : [...before].reverse();
  for (const rel of sequence) {
    if (!chosen.has(rel)) continue;
    const siblings = order.filter((r) => parentRel(r) === parentRel(rel));
    const here = siblings.indexOf(rel);
    const next = siblings[here + offset];
    if (next === undefined || chosen.has(next)) continue;
    const rest = order.filter((r) => r !== rel);
    let at = rest.indexOf(next);
    if (offset > 0) {
      // After the neighbour, and after anything inside it if it is a part.
      while (rest[at + 1] !== undefined && isWithinRel(rest[at + 1] as string, next)) at += 1;
      at += 1;
    }
    rest.splice(at, 0, rel);
    order = rest;
  }
  return order.some((r, i) => r !== before[i]) ? order : null;
}
