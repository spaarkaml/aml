/**
 * Where the next card goes (WP-7.7).
 *
 * Return puts the next idea under the one just finished and Tab puts it to the right, linked.
 * Neither may land on top of something already there, so each starts where it would like to
 * be and steps down past whatever is in the way. Pure, and the same every time.
 */

import type { Box, Diagram } from "@/features/diagram/model";
import { IDEA } from "@/features/diagram/model";

/** The space left between cards that are set down one after another. */
export const GAP = { below: 16, beside: 44 };

interface Point {
  x: number;
  y: number;
}

function overlaps(a: Box, b: Box, slack: number): boolean {
  return (
    a.x < b.x + b.w + slack &&
    b.x < a.x + a.w + slack &&
    a.y < b.y + b.h + slack &&
    b.y < a.y + a.h + slack
  );
}

/** `at`, moved down until a card of `size` there would touch nothing. */
export function clear(
  d: Diagram,
  at: Point,
  size: { w: number; h: number } = IDEA,
  except?: string,
): Point {
  let spot = { x: Math.round(at.x), y: Math.round(at.y) };
  // Each step moves below something not yet passed, so this ends; the bound is for a
  // drawing made by hand that could not be guessed at.
  for (let i = 0; i <= d.nodes.length; i += 1) {
    const box = { ...spot, ...size };
    const inTheWay = d.nodes.find((n) => n.id !== except && overlaps(box, n, GAP.below / 2));
    if (!inTheWay) return spot;
    spot = { x: spot.x, y: inTheWay.y + inTheWay.h + GAP.below };
  }
  return spot;
}

/** Under `card`, in line with its left edge. */
export function below(d: Diagram, card: Box & { id: string }): Point {
  return clear(d, { x: card.x, y: card.y + card.h + GAP.below }, IDEA, card.id);
}

/** To the right of `card`, level with its top: where something linked from it starts. */
export function beside(d: Diagram, card: Box & { id: string }): Point {
  return clear(d, { x: card.x + card.w + GAP.beside, y: card.y }, IDEA, card.id);
}

/** A card of `size` with its middle at `point`, as a top-left corner. */
export function centred(point: Point, size: { w: number; h: number } = IDEA): Point {
  return { x: Math.round(point.x - size.w / 2), y: Math.round(point.y - size.h / 2) };
}
