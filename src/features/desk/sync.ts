import { useLayoutStore } from "@/features/layout/store";
import { useTabsStore } from "@/features/tabs/store";
import { watchBoardSelection } from "./boardSync";
import { onlyNote } from "./selection";
import { useDeskStore } from "./store";

/**
 * How long a selection has to rest on a Note before the editor is given it. Arrowing across
 * a row of cards passes over each for less than this, and none of them is read.
 */
export const SELECT_LOAD_MS = 120;

/**
 * Keeps the editor on whatever Note the Desk has selected (WP-5.12), without a tab.
 *
 * The rules of the slot, all of them:
 * - On the Desk, exactly one Note selected: that Note, once the selection has rested on it.
 * - Anything else selected, or nothing, or the Page in front: nothing — the editor is the
 *   active tab's again. Letting go does not wait.
 * - It is never a tab, never in Back and Forward, never among the recents. It becomes a tab
 *   only by being opened (⌘↩, a double-click), and opening is what empties the slot.
 * - The Note before it is saved before it is replaced: `useEditorStore.open` sees to that.
 *
 * Mounted once, in `App`. Returns the function that stops it.
 */
export function watchDesk(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const wanted = () =>
    useLayoutStore.getState().layout === "desk"
      ? onlyNote(useDeskStore.getState().selection)
      : null;
  const apply = () => {
    timer = null;
    useTabsStore.getState().setTransient(wanted());
  };
  const changed = () => {
    if (timer) clearTimeout(timer);
    if (wanted() === null) apply();
    else timer = setTimeout(apply, SELECT_LOAD_MS);
  };
  const offDesk = useDeskStore.subscribe((s, prev) => {
    if (s.selection === prev.selection) return;
    // A look at one Note's text ends with the Note: nothing, or several, has no text to show.
    if (s.peek && onlyNote(s.selection) === null) s.setPeek(false);
    changed();
  });
  const offLayout = useLayoutStore.subscribe((s, prev) => {
    if (s.layout === prev.layout) return;
    useDeskStore.getState().setPeek(false);
    changed();
  });
  changed();
  // The Whiteboard's selection is the Desk's, and what it last showed is remembered.
  const offBoard = watchBoardSelection();
  return () => {
    offDesk();
    offLayout();
    offBoard();
    if (timer) clearTimeout(timer);
  };
}
