/**
 * Where an arrow key takes the selection (WP-5.12): to the nearest thing in that direction.
 *
 * It is worked out from where things are on screen, not from what each lens knows about
 * itself, so one rule serves a wrapping grid of cards, a table of lanes and a list of rows —
 * and a lens added later moves the same way without being asked how.
 */

export interface Box {
  ref: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Direction = "left" | "right" | "up" | "down";

/** Boxes within this many pixels of each other in one axis are level in it. */
const SLACK = 2;

const overlapsAcross = (a: Box, b: Box) => a.left < b.right - SLACK && b.left < a.right - SLACK;
const overlapsDown = (a: Box, b: Box) => a.top < b.bottom - SLACK && b.top < a.bottom - SLACK;

/** How far apart two boxes are across the page; nothing when one is above the other. */
function gapAcross(a: Box, b: Box): number {
  if (overlapsAcross(a, b)) return 0;
  return a.right <= b.left + SLACK ? b.left - a.right : a.left - b.right;
}

/** Reading order: down the page, and left to right along a line. */
function reading(a: Box, b: Box): number {
  if (overlapsDown(a, b)) return a.left - b.left || a.top - b.top;
  return a.top - b.top || a.left - b.left;
}

/**
 * The box an arrow reaches from `boxes[from]`, as an index into `boxes`, or null when there
 * is nowhere further to go. With nothing to start from (`from` is null) an arrow lands on
 * the first box in reading order — or the last, for ← and ↑.
 *
 * ← and → stay on the line and then wrap to the next one, as a caret does in text. ↑ and ↓
 * go to the nearest line that has anything on it and, on that line, to whatever is most
 * nearly underneath: in a grid that is the same column, and from the short last row of one
 * part it is the nearest card of the next.
 */
export function step(boxes: Box[], from: number | null, direction: Direction): number | null {
  if (boxes.length === 0) return null;
  const order = boxes.map((_, i) => i).sort((a, b) => reading(boxes[a] as Box, boxes[b] as Box));
  const backwards = direction === "left" || direction === "up";
  const here = from === null ? undefined : boxes[from];
  if (from === null || !here) {
    return (backwards ? order[order.length - 1] : order[0]) ?? null;
  }

  if (direction === "left" || direction === "right") {
    const at = order.indexOf(from);
    return order[at + (backwards ? -1 : 1)] ?? null;
  }

  // Everything wholly beyond this box in the direction of travel.
  const beyond = boxes
    .map((box, i) => ({ box, i }))
    .filter(({ box, i }) =>
      i === from
        ? false
        : direction === "down"
          ? box.top >= here.bottom - SLACK
          : box.bottom <= here.top + SLACK,
    );
  if (beyond.length === 0) return null;
  const distance = (box: Box) =>
    direction === "down" ? box.top - here.bottom : here.top - box.bottom;
  // The nearest of them fixes the line; whatever shares that line is a candidate.
  const nearest = beyond.reduce((a, b) => (distance(b.box) < distance(a.box) ? b : a));
  const line = beyond.filter(({ box }) => box === nearest.box || overlapsDown(box, nearest.box));
  const best = line.reduce((a, b) => {
    const da = gapAcross(here, a.box);
    const db = gapAcross(here, b.box);
    if (da !== db) return db < da ? b : a;
    // Both underneath (or equally far to one side): the closer line, then the leftmost.
    const dy = distance(b.box) - distance(a.box);
    if (dy !== 0) return dy < 0 ? b : a;
    return b.box.left < a.box.left ? b : a;
  });
  return best.i;
}
