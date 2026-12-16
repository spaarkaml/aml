/**
 * Making a Note out of an idea (WP-7.7) — the part that is not the Whiteboard's.
 *
 * A Note is made by the ordinary commands, in the ordinary way: a document through the
 * Project's own "add a document" (so it takes its place in the Binder), a story-bible Note
 * through its Type's Template. Kept apart from the store so the store can be tested without
 * a Project, and so there is one place that says how a Whiteboard reaches the rest of AML.
 */

import { useProjectStore } from "@/features/project/store";
import { openNoteAt } from "@/features/quickopen/store";
import { useViewsStore } from "@/features/views/store";
import { commands } from "@/ipc";

/** Where a Note made from an idea goes. */
export type Destination =
  /** A document in the part at `rel`, or at the top of the Project when `rel` is empty. */
  | { kind: "part"; rel: string }
  /** A story-bible Note of this Type, in the Type's folder, from its Template. */
  | { kind: "bible"; type: string };

/**
 * Makes the Note and returns its Folio-relative path, or `null` when it could not be made.
 * `project` has to be the Project you are in: that is the one whose Binder the new document
 * is written into.
 */
export async function makeNote(
  project: string,
  destination: Destination,
  title: string,
  synopsis: string,
): Promise<string | null> {
  const store = useProjectStore.getState();
  if (store.current !== project) return null;
  if (destination.kind === "bible") {
    const path = await store.newBibleNote(destination.type, title);
    if (path && synopsis) await commands.viewCellWrite(path, "synopsis", synopsis);
    return path;
  }
  const path = await store.addDocument(title, destination.rel);
  if (path && synopsis) await useProjectStore.getState().card(path, { synopsis });
  return path;
}

/** The Types a story bible starts with: `bible.rs::STARTING`, as Appearances offers them. */
export const BIBLE_TYPES = ["character", "place", "faction", "item"];

/**
 * One screen has the page at a time: a Whiteboard that opens puts away the View or the
 * Project screen that was there, as a View does — so that leaving the Whiteboard for a Note
 * shows the Note, and not a screen that was waiting behind it.
 */
export function takeThePage(): void {
  useViewsStore.getState().close();
  useProjectStore.getState().show(null);
}

/** Opens the Note a card stands for, in the page. */
export function openNote(path: string): void {
  openNoteAt(path, null);
}
