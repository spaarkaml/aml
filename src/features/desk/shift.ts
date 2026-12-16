import { useOutlinerStore } from "@/features/project/outlinerStore";
import { useProjectStore } from "@/features/project/store";
import { lanesOf, moveBetween, neighbourLane } from "@/features/project/threads";
import type { Direction } from "./moves";
import { lastPicked, revealSelection } from "./pick";
import { notesIn, onlyNote } from "./selection";
import { useDeskStore } from "./store";

/**
 * ⌥-arrows move the thing, not the selection (WP-5.12). What "move" means is the lens's: the
 * Binder has one order and a card or a row is a place in it, while a Thread's lane is a
 * place in the Project's plot. Each function here is one lens's answer, returning whether it
 * did anything; `Lens.shift` names which one a lens uses.
 */

/** Left and up are earlier in the book; right and down are later. */
const offsetOf = (direction: Direction): -1 | 1 =>
  direction === "left" || direction === "up" ? -1 : 1;

/** The selected documents, which are all that a place in the Binder can be given to. */
const documents = () => notesIn(useDeskStore.getState().selection);

/**
 * The Corkboard: a card goes earlier or later among its part's cards. The selection stays on
 * it, and the card is shown where it landed.
 */
export function shiftOnCorkboard(direction: Direction): boolean {
  const notes = documents();
  if (notes.length === 0) return false;
  void useProjectStore
    .getState()
    .shift(notes, offsetOf(direction))
    .then(() => requestAnimationFrame(revealSelection));
  return true;
}

/**
 * The Outliner: a row goes up or down. Not while it is sorted: the rows are then in some
 * other order, and moving a document in the Binder would change nothing the writer could see.
 */
export function shiftInOutliner(direction: Direction): boolean {
  if (useOutlinerStore.getState().isSorted()) return false;
  return shiftOnCorkboard(direction);
}

/**
 * Threads: ↑ and ↓ send the document's card to the lane above or below, which is to take it
 * off the thread it was on and put it on that one. The card is the one last selected, since a
 * document on two threads has two; the lane of no thread is the last lane, and the way off a
 * thread is down into it. ← and → have nowhere to go: documents are not reordered here.
 */
export function shiftInThreads(direction: Direction): boolean {
  if (direction !== "up" && direction !== "down") return false;
  const { project } = useProjectStore.getState();
  const note = onlyNote(useDeskStore.getState().selection);
  const item = project?.binder.find((i) => i.kind === "note" && i.path === note);
  if (!project || !item) return false;
  const lanes = lanesOf(project).map((lane) => lane.thread);
  // The lane of the card that was picked; failing that, the only lane there is for it.
  const picked = lastPicked()?.closest<HTMLElement>("[data-thread]");
  const from = picked ? picked.dataset.thread || null : (item.threads[0] ?? null);
  const to = neighbourLane(lanes, from, offsetOf(direction));
  if (to === undefined) return false;
  void useProjectStore.getState().noteThreads(item.path, moveBetween(item.threads, from, to));
  return true;
}
