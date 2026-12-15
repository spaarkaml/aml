/**
 * Undo for the diagram editor: one step per gesture, not one per event.
 *
 * A drag is a hundred pointer moves and a label is a dozen keystrokes, and neither is what
 * anyone means by "the last thing I did". So a change may name the gesture it belongs to, and
 * every change that names the same one — until the gesture is settled — shares a single
 * entry: the document as it stood before the gesture began. ⌘Z after dragging a shape puts it
 * back where it was picked up, and a long drag costs one entry rather than the whole history.
 *
 * Pure, and generic over what a document is, so it is tested without a store or a DOM.
 */

export interface History<T> {
  past: T[];
  future: T[];
  /** The gesture still being folded into the newest entry of `past`, if one is under way. */
  gesture: string | null;
}

/** How many steps back are kept. Gestures, now, rather than pointer events. */
export const HISTORY = 60;

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [], gesture: null };
}

/**
 * Notes that `current` is about to be replaced.
 *
 * With no gesture named the change is a step of its own. With one, only the first change of
 * the gesture is recorded — what it records is the document before the gesture started, which
 * is the only state worth going back to.
 */
export function record<T>(h: History<T>, current: T, gesture: string | null = null): History<T> {
  if (gesture !== null && h.gesture === gesture) return h;
  return { past: [...h.past, current].slice(-HISTORY), future: [], gesture };
}

/**
 * Ends the gesture under way: the next change starts a new step even if it names the same one.
 *
 * A gesture that finished exactly where it began — a shape dragged out and back — takes its
 * entry with it, or the next ⌘Z would appear to do nothing.
 */
export function settle<T>(h: History<T>, current: T): History<T> {
  if (h.gesture === null) return h;
  if (h.past[h.past.length - 1] === current) {
    return { past: h.past.slice(0, -1), future: h.future, gesture: null };
  }
  return { ...h, gesture: null };
}

/** One step back, or `null` when there is nothing to go back to. */
export function undo<T>(h: History<T>, current: T): { history: History<T>; doc: T } | null {
  const settled = settle(h, current);
  const previous = settled.past[settled.past.length - 1];
  if (previous === undefined) return null;
  return {
    doc: previous,
    history: {
      past: settled.past.slice(0, -1),
      future: [current, ...settled.future],
      gesture: null,
    },
  };
}

/** One step forward again, or `null` when nothing has been undone. */
export function redo<T>(h: History<T>, current: T): { history: History<T>; doc: T } | null {
  const next = h.future[0];
  if (next === undefined) return null;
  return {
    doc: next,
    history: { past: [...h.past, current], future: h.future.slice(1), gesture: null },
  };
}
