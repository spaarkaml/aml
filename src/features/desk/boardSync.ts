import { useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { useProjectStore } from "@/features/project/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { refsOf, sameSelection, selectionOf } from "./boardSelection";
import { lensFor } from "./lenses";
import { onlyOnBoard, type Ref, whiteboardRenamed } from "./selection";
import { deskShown } from "./shown";
import { useDeskStore, whiteboardKey } from "./store";

/**
 * Keeps the Whiteboard's selection and the Desk's one thing (WP-5.12 A).
 *
 * Neither is a copy of the other. The Desk's is the truth: whatever it selects that has a card
 * or a mark on the open Whiteboard is selected there (`selectionOf`), always, so that showing
 * the lens shows what you had. The other way — you clicked a card on the canvas — is the Desk
 * following the stage, and only while the stage is what you are using: an idea captured from
 * another lens is selected on the Whiteboard and does not move you off the Note you were on.
 *
 * Also here, because it is the same subscription to the same store: which Whiteboard a
 * Project last showed, and saving as the Layout or the lens changes.
 */
export function watchBoardSelection(): () => void {
  const desk = useDeskStore;
  const board = useWhiteboardStore;
  /** What the stage's selection last became on the Desk, so a rename of one is followed. */
  let mapped: Ref[] = [];
  let pushing = false;

  const lensIsBoard = () => {
    if (!deskShown()) return false;
    const project = useProjectStore.getState().project;
    return lensFor(project, desk.getState().lens)?.id === "whiteboard";
  };

  /** Desk → stage. */
  const push = () => {
    const b = board.getState();
    if (!b.path || !b.project) return;
    const wanted = selectionOf(b.doc, b.project, b.path, desk.getState().selection);
    if (sameSelection(wanted, b.selection)) return;
    pushing = true;
    try {
      b.select(wanted);
    } finally {
      pushing = false;
    }
    const after = board.getState();
    if (after.project && after.path) {
      mapped = refsOf(after.doc, after.project, after.path, after.selection);
    }
  };

  /** Stage → Desk, when the stage is what is in use. */
  const pull = () => {
    if (pushing || !lensIsBoard()) return;
    const b = board.getState();
    if (!b.path || !b.project) return;
    const refs = refsOf(b.doc, b.project, b.path, b.selection);
    mapped = refs;
    desk.getState().selectOnly(refs);
  };

  /** The stage's things changed what they are (an idea made a Note), not what is picked. */
  const repair = () => {
    if (pushing || !lensIsBoard()) return;
    const b = board.getState();
    if (!b.path || !b.project) return;
    const refs = refsOf(b.doc, b.project, b.path, b.selection);
    if (refs.length === mapped.length && refs.every((r, i) => r === mapped[i])) return;
    const kept = desk.getState().selection.filter((r) => !mapped.includes(r));
    mapped = refs;
    desk.getState().selectOnly([...kept, ...refs]);
  };

  const offDesk = desk.subscribe((s, prev) => {
    if (s.selection !== prev.selection) push();
    // Away from the Whiteboard's lens, or onto it: what is unsaved is written, and what is
    // selected is shown.
    if (s.lens !== prev.lens) {
      void board.getState().save();
      push();
    }
  });

  const offBoard = board.subscribe((s, prev) => {
    if (s.selection !== prev.selection) pull();
    else if (s.doc !== prev.doc) repair();

    // The file the Desk shows for this Project is the one just opened, made or renamed.
    if (s.path !== prev.path) {
      if (s.path && s.project) {
        const root = useFolioStore.getState().folio?.root;
        desk.getState().setWhiteboard(whiteboardKey(root, s.project), s.path);
      }
      const d = desk.getState();
      // What was selected on a Whiteboard follows it through a rename — the path changes with
      // nothing between — and is let go of when it is closed or another is opened (which
      // always passes through closed).
      const next =
        prev.path && s.path
          ? whiteboardRenamed(d.selection, prev.path, s.path)
          : onlyOnBoard(d.selection, s.path);
      if (next !== d.selection) d.selectOnly(next);
      push();
    }
  });

  // Leaving the Desk for the Page writes what is unsaved at once, rather than in a moment.
  const offLayout = useLayoutStore.subscribe((s, prev) => {
    if (s.layout !== prev.layout) void board.getState().save();
  });

  return () => {
    offDesk();
    offBoard();
    offLayout();
  };
}
