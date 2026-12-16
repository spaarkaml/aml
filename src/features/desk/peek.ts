import { useLayoutStore } from "@/features/layout/store";
import { OWN } from "./pick";
import { onlyNote } from "./selection";
import { deskShown } from "./shown";
import { useDeskStore } from "./store";

/**
 * Peek (WP-5.12): the Context panel widened over the centre onto the selected Note's text, so
 * that "fix the line I just thought of" and a first paragraph written from its card need no
 * trip to the Page. It is only ever a look at one Note — `sync.ts` ends it when the selection
 * is anything else.
 */

/** Whether there is a Note to peek at: the Desk is in front and exactly one Note is selected. */
export function peekable(): boolean {
  return deskShown() && onlyNote(useDeskStore.getState().selection) !== null;
}

/** Opens or closes Peek. Opening shows the Context panel if it was put away. */
export function peekAtText(on: boolean): void {
  if (on && !peekable()) return;
  if (on) useLayoutStore.getState().openPanel("right");
  useDeskStore.getState().setPeek(on);
}

/**
 * Things that use the Space bar for themselves, and so keep it: a button (it presses), a
 * link, a disclosure, and the stage a Whiteboard or a diagram is drawn on (it pans). A card is
 * a button too, or has one for its title — clicking a card leaves the keyboard on it — but it
 * is the very thing that is selected and peeked at, so a button inside a card counts as the
 * card unless it is one of the card's own controls (its menu, a field, a link).
 * Fields and the text never get this far: the registry leaves non-global keys alone in them.
 */
const OWN_SPACE =
  'button, [role="button"], a[href], summary, [role="menuitem"], [role="option"], [data-testid="whiteboard-stage"], [data-testid="diagram-stage"], [data-own-space]';

/** Whether a press of Space now is Peek's: the Desk, one Note, and nothing else wanting it. */
export function spaceIsForPeek(): boolean {
  if (!peekable()) return false;
  const active = document.activeElement;
  const own = active?.closest(OWN_SPACE);
  if (own && (!own.closest("[data-ref]") || own.matches(OWN))) return false;
  // Over the stage Space is the pan, whatever has the keyboard.
  if (document.querySelector('[data-testid="whiteboard-stage"]:hover')) return false;
  return true;
}
