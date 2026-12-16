import { create } from "zustand";

/**
 * Where the one editor is showing (WP-5.12): in the centre of the Page, compact in the
 * Desk's Context panel, or nowhere — mounted, but with no slot on screen to hold it.
 *
 * It is a store of its own, not a prop, because the two things that need it are far apart:
 * `NoteEditor` (what to draw, whether to take the focus) and the writing-modes plugin (Focus
 * and Typewriter belong to the Page only). Only `EditorSlot` ever sets it.
 */
export type EditorPlace = "page" | "compact";

interface PlaceState {
  place: EditorPlace | null;
  set: (place: EditorPlace | null) => void;
}

export const useEditorPlace = create<PlaceState>((set) => ({
  place: null,
  set: (place) => set({ place }),
}));

/** The place now, for code that is not a component. */
export const editorPlace = (): EditorPlace | null => useEditorPlace.getState().place;
