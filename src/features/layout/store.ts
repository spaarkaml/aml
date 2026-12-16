import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Per-device layout state (ADR-004: never inside the Folio).
 * A side panel is either closed, open as a slide-over (overlay), or pinned (takes space).
 *
 * A Layout is one of the app's two halves (WP-5.12): the **Desk** is for planning — one
 * Project laid out through a lens, the Browser and the Context panel beside it — and the
 * **Page** is for writing. Each keeps its own panels, so pinning the Browser on the Page
 * survives a visit to the Desk and the other way round.
 */
export type LayoutName = "desk" | "page";
export type Side = "left" | "right";
/**
 * Which list the left panel shows. Lives here because it is layout, not any one feature.
 * Three, so they fit one line: Tags now sit under Search, and the Daily strip under the Folio
 * tree, because that is where each is reached for (WP-3.10).
 */
export type LeftView = "folio" | "boundings" | "search";

export interface PanelState {
  open: boolean;
  pinned: boolean;
  width: number;
}

/** The two side panels of one Layout. */
export interface Panels {
  left: PanelState;
  right: PanelState;
}

interface LayoutState extends Panels {
  /** The Layout in front. `left` and `right` are its panels. */
  layout: LayoutName;
  /** The panels of the Layout that is not in front, exactly as it left them. */
  away: Panels;
  leftView: LeftView;
  setLeftView: (view: LeftView) => void;
  setLayout: (name: LayoutName) => void;
  toggleLayout: () => void;
  togglePanel: (side: Side) => void;
  openPanel: (side: Side) => void;
  setPinned: (side: Side, pinned: boolean) => void;
  togglePinned: (side: Side) => void;
  setWidth: (side: Side, width: number) => void;
  closeOverlays: () => void;
}

/**
 * What each Layout starts with on a device that has never arranged it. The Page starts with
 * the Browser pinned, as a new install always has; the Desk with both panels pinned, because
 * its three regions are the point of it.
 */
export const LAYOUT_DEFAULTS: Record<LayoutName, Panels> = {
  desk: {
    left: { open: true, pinned: true, width: 240 },
    right: { open: true, pinned: true, width: 320 },
  },
  page: {
    left: { open: true, pinned: true, width: 260 },
    right: { open: false, pinned: false, width: 320 },
  },
};

export const MIN_PANEL_WIDTH = 200;
export const MAX_PANEL_WIDTH = 560;

/**
 * v1 had five left views. A device left on one of the two that went away lands on the tab
 * that now holds it — Tags under Search, the Daily strip under the Folio tree — rather than
 * on an empty panel.
 *
 * v2 had one pair of panels and a Layout that was only a preset for them: "desk" meant "the
 * Browser is pinned". The Desk is now the planning half of the app (WP-5.12), and an update
 * must not move anybody onto it — so whichever Layout a device was on, it lands on the Page
 * with its panels exactly as they were, and the Desk waits with its defaults until asked for.
 */
export function migrateLayout(state: unknown, version: number): LayoutState {
  let s = (state ?? {}) as Partial<LayoutState> & { leftView?: string };
  if (version < 2) {
    const moved: Record<string, LeftView> = { tags: "search", daily: "folio" };
    const view = s.leftView ?? "folio";
    s = { ...s, leftView: moved[view] ?? (view as LeftView) };
  }
  if (version < 3) {
    s = {
      ...s,
      layout: "page",
      left: s.left ?? LAYOUT_DEFAULTS.page.left,
      right: s.right ?? LAYOUT_DEFAULTS.page.right,
      away: LAYOUT_DEFAULTS.desk,
    };
  }
  return s as LayoutState;
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set, get) => ({
      layout: "page",
      ...LAYOUT_DEFAULTS.page,
      away: LAYOUT_DEFAULTS.desk,
      leftView: "folio",
      setLeftView: (leftView) => set({ leftView }),
      setLayout: (name) => {
        if (get().layout !== name) get().toggleLayout();
      },
      // The two Layouts change places: the one in front is put away as it stands, and the
      // other comes back as it was left.
      toggleLayout: () =>
        set((s) => ({
          layout: s.layout === "desk" ? "page" : "desk",
          left: s.away.left,
          right: s.away.right,
          away: { left: s.left, right: s.right },
        })),
      togglePanel: (side) => set((s) => ({ [side]: { ...s[side], open: !s[side].open } })),
      openPanel: (side) => set((s) => ({ [side]: { ...s[side], open: true } })),
      setPinned: (side, pinned) =>
        set((s) => ({ [side]: { ...s[side], pinned, open: pinned ? true : s[side].open } })),
      togglePinned: (side) =>
        set((s) => {
          const pinned = !s[side].pinned;
          return { [side]: { ...s[side], pinned, open: pinned ? true : s[side].open } };
        }),
      setWidth: (side, width) =>
        set((s) => ({
          [side]: {
            ...s[side],
            width: Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, Math.round(width))),
          },
        })),
      closeOverlays: () =>
        set((s) => ({
          left: s.left.pinned ? s.left : { ...s.left, open: false },
          right: s.right.pinned ? s.right : { ...s.right, open: false },
        })),
    }),
    {
      name: "aml.layout",
      version: 3,
      migrate: migrateLayout,
    },
  ),
);
