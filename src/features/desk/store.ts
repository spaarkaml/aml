import { create } from "zustand";
import { persist } from "zustand/middleware";
import { extended, type Ref, toggled } from "./selection";

/**
 * What the Desk itself remembers (WP-5.12): which lens it is showing, which Whiteboard each
 * Project last showed, and what is selected.
 *
 * Nothing else. Every fact the Desk shows is a Note's front matter, the Project's manifest, a
 * Whiteboard's file or the text, and every edit is the write those already had — so this is
 * per device and never enters the Folio (ADR-004). The lens and the Whiteboards are kept
 * between launches; the selection is not, since what you had your finger on yesterday is not
 * where you are today.
 *
 * The lens is held as the plain id it was given. Whether a Project can show it — Appearances
 * needs a story bible — is `lensFor`'s to answer, in `lenses.tsx`, so this store knows
 * nothing about the lenses and anything may import it.
 */
interface DeskState {
  lens: string;
  /**
   * The Whiteboard each Project last showed on this device, by Folio and Project
   * (`whiteboardKey`): which of a Project's Whiteboards the lens has when it is shown, and
   * where a captured idea goes. Per device, like the lens (WP-5.12 A).
   */
  whiteboards: Record<string, string>;
  setWhiteboard: (key: string, path: string) => void;
  forgetWhiteboard: (key: string) => void;
  /** References, oldest first: the last is the one the arrow keys move from. */
  selection: Ref[];
  /**
   * Peek: the Context panel widened over the centre onto the selected Note's text. Never kept —
   * it is a moment's look, and it ends when the selection is no longer one Note (`sync.ts`).
   */
  peek: boolean;
  setPeek: (on: boolean) => void;
  setLens: (lens: string) => void;
  /** A click: this and nothing else. */
  select: (ref: Ref) => void;
  /** A ⇧-click or a ⌘-click: this as well, or not this after all. */
  toggle: (ref: Ref) => void;
  /** A ⇧-arrow from `from` onto `to`. */
  extend: (from: Ref | null, to: Ref) => void;
  /** Replaces the whole selection. */
  selectOnly: (refs: Ref[]) => void;
  clear: () => void;
}

/** The same Project in two Folios is two Projects. */
export function whiteboardKey(root: string | null | undefined, project: string): string {
  return `${root ?? ""}::${project}`;
}

const same = (a: Ref[], b: Ref[]) => a.length === b.length && a.every((r, i) => r === b[i]);

export const useDeskStore = create<DeskState>()(
  persist(
    (set, get) => ({
      lens: "",
      whiteboards: {},
      selection: [],
      peek: false,
      setPeek: (on) => set({ peek: on }),
      setLens: (lens) => set({ lens }),
      setWhiteboard: (key, path) =>
        set((s) =>
          s.whiteboards[key] === path ? s : { whiteboards: { ...s.whiteboards, [key]: path } },
        ),
      forgetWhiteboard: (key) =>
        set((s) => {
          if (!(key in s.whiteboards)) return s;
          const whiteboards = { ...s.whiteboards };
          delete whiteboards[key];
          return { whiteboards };
        }),
      select: (ref) => get().selectOnly([ref]),
      toggle: (ref) => set((s) => ({ selection: toggled(s.selection, ref) })),
      extend: (from, to) => set((s) => ({ selection: extended(s.selection, from, to) })),
      // The same selection again is the same array: nothing that reads it is told it moved.
      selectOnly: (refs) => {
        if (!same(get().selection, refs)) set({ selection: refs });
      },
      clear: () => get().selectOnly([]),
    }),
    {
      name: "aml.desk",
      version: 1,
      partialize: (s) => ({ lens: s.lens, whiteboards: s.whiteboards }),
    },
  ),
);
