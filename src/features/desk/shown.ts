import { useLayoutStore } from "@/features/layout/store";
import { useViewsStore } from "@/features/views/store";

/**
 * Whether the Desk has the centre: the Layout is the Desk and no View is in front of it. (A
 * View is a place of its own, and covers whichever Layout it was opened from. A Whiteboard is
 * not: it is the Desk's first lens.)
 */
export function deskShown(): boolean {
  return useLayoutStore.getState().layout === "desk" && useViewsStore.getState().view === null;
}

/** `deskShown`, for a component. */
export function useDeskShown(): boolean {
  const desk = useLayoutStore((s) => s.layout === "desk");
  const view = useViewsStore((s) => s.view !== null);
  return desk && !view;
}
