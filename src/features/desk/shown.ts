import { useLayoutStore } from "@/features/layout/store";
import { useViewsStore } from "@/features/views/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";

/**
 * Whether the Desk has the centre: the Layout is the Desk and neither a View nor a
 * Whiteboard is in front of it. (Each of those is a place of its own, and covers whichever
 * Layout it was opened from.)
 */
export function deskShown(): boolean {
  const whiteboard = useWhiteboardStore.getState();
  return (
    useLayoutStore.getState().layout === "desk" &&
    useViewsStore.getState().view === null &&
    whiteboard.path === null &&
    whiteboard.naming === null
  );
}

/** `deskShown`, for a component. */
export function useDeskShown(): boolean {
  const desk = useLayoutStore((s) => s.layout === "desk");
  const view = useViewsStore((s) => s.view !== null);
  const whiteboard = useWhiteboardStore((s) => s.path !== null || s.naming !== null);
  return desk && !view && !whiteboard;
}
