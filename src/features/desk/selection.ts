import { remapPath } from "@/lib/paths";

/**
 * What is selected on the Desk (WP-5.12), as references rather than as cards.
 *
 * A selection is not "this card in this lens": it is a Note, a Thread or a part, and every
 * lens and the Binder light up whatever they show of it. That is the whole of what makes
 * three screens one — select a card on the Corkboard, change lens, and you are looking at
 * the same document where Threads puts it.
 *
 * A reference is a string so it can be an attribute on the element that shows it
 * (`data-ref`), which is how the arrow keys find their way about without any lens having to
 * describe its own geometry.
 */
export type Ref = string;

export type Selected =
  | { kind: "note"; path: string }
  | { kind: "thread"; name: string }
  | { kind: "part"; rel: string }
  // What stands on a Whiteboard and is not a Note's card (WP-5.12 A): `<whiteboard path>#<id>`.
  | { kind: "idea"; whiteboard: string; id: string }
  | { kind: "link"; whiteboard: string; id: string }
  | { kind: "frame"; whiteboard: string; id: string };

/** The kinds that live on a Whiteboard. A Note's card on one is the Note's, `note:`. */
export type OnBoard = "idea" | "link" | "frame";

export const noteRef = (path: string): Ref => `note:${path}`;
export const threadRef = (name: string): Ref => `thread:${name}`;
export const partRef = (rel: string): Ref => `part:${rel}`;
export const boardRef = (kind: OnBoard, whiteboard: string, id: string): Ref =>
  `${kind}:${whiteboard}#${id}`;

/** What a reference names, or null for one this version does not know. */
export function parseRef(ref: Ref): Selected | null {
  const at = ref.indexOf(":");
  const kind = ref.slice(0, at);
  const rest = ref.slice(at + 1);
  if (at === -1 || rest === "") return null;
  if (kind === "note") return { kind, path: rest };
  if (kind === "thread") return { kind, name: rest };
  if (kind === "part") return { kind, rel: rest };
  if (kind === "idea" || kind === "link" || kind === "frame") {
    // A Whiteboard's path cannot hold a `#` we would mistake for the id's: the id is the last.
    const hash = rest.lastIndexOf("#");
    if (hash <= 0 || hash === rest.length - 1) return null;
    const whiteboard = rest.slice(0, hash);
    const id = rest.slice(hash + 1);
    return kind === "idea"
      ? { kind: "idea", whiteboard, id }
      : kind === "link"
        ? { kind: "link", whiteboard, id }
        : { kind: "frame", whiteboard, id };
  }
  return null;
}

/** The Notes in a selection, in the order they were selected. */
export function notesIn(selection: Ref[]): string[] {
  const out: string[] = [];
  for (const ref of selection) {
    const s = parseRef(ref);
    if (s?.kind === "note") out.push(s.path);
  }
  return out;
}

/** The one Note selected, when the selection is exactly one Note and nothing else. */
export function onlyNote(selection: Ref[]): string | null {
  if (selection.length !== 1) return null;
  const s = parseRef(selection[0] ?? "");
  return s?.kind === "note" ? s.path : null;
}

/** ⇧-click and ⌘-click: in if it was out, out if it was in. The newest is last. */
export function toggled(selection: Ref[], ref: Ref): Ref[] {
  return selection.includes(ref) ? selection.filter((r) => r !== ref) : [...selection, ref];
}

/**
 * ⇧-arrow from `from` onto `to`. Moving onto something not selected takes it in; moving back
 * onto what is already selected lets go of the one just left, so a run can be shortened the
 * way it was lengthened.
 */
export function extended(selection: Ref[], from: Ref | null, to: Ref): Ref[] {
  if (!selection.includes(to)) return [...selection, to];
  const kept = from && from !== to ? selection.filter((r) => r !== from) : selection;
  // The one arrived at becomes the newest: the next arrow starts from it.
  return [...kept.filter((r) => r !== to), to];
}

/** The selection after `from` was renamed or moved to `to` (a folder carries what is in it). */
export function renamed(selection: Ref[], from: string, to: string, project: string): Ref[] {
  return selection.map((ref) => {
    const s = parseRef(ref);
    if (s?.kind === "note") return noteRef(remapPath(s.path, from, to));
    if (s?.kind === "part") {
      const path = remapPath(`${project}/${s.rel}`, from, to);
      return path.startsWith(`${project}/`) ? partRef(path.slice(project.length + 1)) : ref;
    }
    return ref;
  });
}

/** The selection after a Thread was renamed; an empty name is the Thread being removed. */
export function threadRenamed(selection: Ref[], from: string, to: string): Ref[] {
  const old = threadRef(from);
  if (!selection.includes(old)) return selection;
  const next = to.trim();
  return next
    ? selection.map((r) => (r === old ? threadRef(next) : r))
    : selection.filter((r) => r !== old);
}

/**
 * The selection after the Whiteboard at `from` was renamed or moved to `to`: what was selected
 * on it is still selected, on the file's new name.
 */
export function whiteboardRenamed(selection: Ref[], from: string, to: string): Ref[] {
  let changed = false;
  const next = selection.map((ref) => {
    const s = parseRef(ref);
    if (
      (s?.kind === "idea" || s?.kind === "link" || s?.kind === "frame") &&
      s.whiteboard === from
    ) {
      changed = true;
      return boardRef(s.kind, to, s.id);
    }
    return ref;
  });
  return changed ? next : selection;
}

/** The selection without anything that was on a Whiteboard other than `keep`. */
export function onlyOnBoard(selection: Ref[], keep: string | null): Ref[] {
  const kept = selection.filter((ref) => {
    const s = parseRef(ref);
    const onBoard = s?.kind === "idea" || s?.kind === "link" || s?.kind === "frame";
    return !onBoard || s.whiteboard === keep;
  });
  return kept.length === selection.length ? selection : kept;
}
