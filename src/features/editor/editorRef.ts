import type { Editor } from "@tiptap/core";

/** The one live editor instance (single note in WP-1.2; tabs make this a map in WP-1.5). */
let active: Editor | null = null;
/** Mounted but out of sight: the Desk has the centre (WP-5.12). */
let dormant = false;

export function setActiveEditor(editor: Editor | null): void {
  active = editor;
  if (import.meta.env.DEV) {
    // Exposed for e2e/debugging only; never present in production builds.
    (window as unknown as { __amlEditor?: Editor | null }).__amlEditor = editor;
  }
}

/**
 * The editor in front of the writer, for anything that acts at the caret — a format, an
 * insert, a split, a jump to a heading. Null while the editor is dormant: on the Desk a note
 * is loaded so its properties can be edited, but nothing may type into text nobody can see.
 */
export function getActiveEditor(): Editor | null {
  return dormant ? null : active;
}

/** Says whether the editor is mounted out of sight. Only `NoteEditor` knows. */
export function setEditorDormant(value: boolean): void {
  dormant = value;
}

/** Which reading of which note each editor was made with. */
const made = new WeakMap<Editor, { path: string | null; version: number }>();

/** Records what an editor was made to hold. Called as it is made, with what made it. */
export function stampEditor(editor: Editor, path: string | null, version: number): void {
  made.set(editor, { path, version });
}

/**
 * The live editor, but only if it holds this reading of this note.
 *
 * The store learns of a new note a render before the editor is rebuilt around it, and for
 * that moment the live editor is still the last note's. Anything that edits "the open note"
 * through the editor has to ask this way: a change dispatched into the old instance would be
 * taken for the new note's text and saved over it. It mattered little while notes changed
 * only when a tab was clicked; on the Desk the note changes as the selection moves (WP-5.12).
 */
export function editorHolding(path: string | null, version: number): Editor | null {
  if (!active) return null;
  const stamp = made.get(active);
  return stamp && stamp.path === path && stamp.version === version ? active : null;
}

let caretAtEnd = false;

/**
 * Asks the next note that opens to put the caret at its end rather than its start. A Daily
 * note is opened to add to, and the place to add is the bottom of it.
 */
export function openAtEnd(): void {
  caretAtEnd = true;
}

/** Where the note now opening should put the caret; asking uses the request up. */
export function takeCaretPlace(): "start" | "end" {
  const place = caretAtEnd ? "end" : "start";
  caretAtEnd = false;
  return place;
}
