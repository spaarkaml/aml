/**
 * Moving the selection with the arrow keys (WP-7.7): the nearest card in that direction.
 *
 * "Nearest" is the card you would point at, which is not the one with the smallest distance:
 * a card almost straight ahead and a little further off is a better answer to → than one
 * close by but mostly above. So a card has to lie ahead at all, cards inside the quarter
 * the arrow points into are preferred to cards outside it, and among those the distance
 * sideways counts double. Pure, so it is tested without a stage.
 */

export type Direction = "left" | "right" | "up" | "down";

interface Card {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

function centreOf(c: Card): Point {
  return { x: c.x + c.w / 2, y: c.y + c.h / 2 };
}

/** How far ahead and how far to the side `to` is of `from`, going `direction`. */
function along(from: Point, to: Point, direction: Direction): { ahead: number; aside: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  switch (direction) {
    case "left":
      return { ahead: -dx, aside: Math.abs(dy) };
    case "right":
      return { ahead: dx, aside: Math.abs(dy) };
    case "up":
      return { ahead: -dy, aside: Math.abs(dx) };
    default:
      return { ahead: dy, aside: Math.abs(dx) };
  }
}

/** The card to go to from `from` in `direction`, or `null` when nothing lies that way. */
export function nearest(cards: Card[], from: string, direction: Direction): string | null {
  const origin = cards.find((c) => c.id === from);
  if (!origin) return null;
  const start = centreOf(origin);
  let best: { id: string; inside: boolean; score: number } | null = null;
  for (const card of cards) {
    if (card.id === from) continue;
    const { ahead, aside } = along(start, centreOf(card), direction);
    if (ahead <= 0) continue;
    const inside = aside <= ahead;
    const score = ahead + aside * 2;
    // Cards are looked at in the drawing's own order, and only a strictly better one takes
    // the place of an earlier one — so the answer is the same every time.
    const better =
      best === null || (inside && !best.inside) || (inside === best.inside && score < best.score);
    if (better) best = { id: card.id, inside, score };
  }
  return best?.id ?? null;
}

/** The card whose middle is closest to `point`: where the arrows start with nothing selected. */
export function nearestTo(cards: Card[], point: Point): string | null {
  let best: { id: string; distance: number } | null = null;
  for (const card of cards) {
    const c = centreOf(card);
    const distance = Math.hypot(c.x - point.x, c.y - point.y);
    if (best === null || distance < best.distance) best = { id: card.id, distance };
  }
  return best?.id ?? null;
}
