import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { View } from "@/features/diagram/editing";

interface CamerasState {
  /** Where each Whiteboard was left on this device, by Folio and path. */
  views: Record<string, View>;
  remember: (key: string, view: View) => void;
  forget: (key: string) => void;
  /** A Whiteboard was renamed: what was remembered of it goes with it. */
  move: (from: string, to: string) => void;
}

/**
 * The camera of each Whiteboard (WP-7.7): how far in you were and what you were looking at.
 *
 * It is where you are looking, not a fact about the Whiteboard, and two machines with
 * different windows should not fight over it — so it is per device, in `localStorage`, and
 * never enters the file or the Folio (ADR-004).
 */
export const useCamerasStore = create<CamerasState>()(
  persist(
    (set) => ({
      views: {},
      remember: (key, view) => set((s) => ({ views: { ...s.views, [key]: view } })),
      forget: (key) =>
        set((s) => {
          if (!(key in s.views)) return s;
          const views = { ...s.views };
          delete views[key];
          return { views };
        }),
      move: (from, to) =>
        set((s) => {
          const view = s.views[from];
          if (!view) return s;
          const views = { ...s.views, [to]: view };
          delete views[from];
          return { views };
        }),
    }),
    { name: "aml.whiteboards", version: 1 },
  ),
);

/** The same Whiteboard path in two Folios is two Whiteboards. */
export function cameraKey(root: string | null | undefined, path: string): string {
  return `${root ?? ""}::${path}`;
}
