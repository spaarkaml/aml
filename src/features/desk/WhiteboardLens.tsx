import { useEffect, useRef } from "react";
import { useFolioStore } from "@/features/folio/store";
import { useProjectStore } from "@/features/project/store";
import { focusStage } from "@/features/whiteboard/focus";
import { NotePicker } from "@/features/whiteboard/NotePicker";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import wb from "@/features/whiteboard/Whiteboard.module.css";
import { WhiteboardStage } from "@/features/whiteboard/WhiteboardStage";
import { focusCapture } from "./CaptureField";
import { chooseWhiteboard } from "./capture";
import styles from "./capture.module.css";
import { useDeskStore, whiteboardKey } from "./store";
import { useWhiteboardUi } from "./whiteboardUi";

/**
 * The Whiteboard as the Desk's first lens (WP-5.12 A): WP-7.7's stage and its store, in the
 * centre, with its own name, controls and "is it saved" in the path bar.
 *
 * Which Whiteboard is showing is per device, per Project: the one the device last showed, or
 * failing that the Project's newest. A Project with none shows a clear canvas and a sentence,
 * and the capture field — which is what makes the first one.
 *
 * Leaving is not done here by watching anything: closing the lens, the Project or the Layout
 * takes this component away, and what is unsaved is written as it goes. (Going to a note, a
 * View or another Whiteboard are done by `navigation/screens.ts` and the store's own `open`.)
 */
export function WhiteboardLens() {
  const project = useProjectStore((s) => s.project);
  const path = useWhiteboardStore((s) => s.path);
  const naming = useWhiteboardStore((s) => s.naming);
  const boardProject = useWhiteboardStore((s) => s.project);
  const stale = useWhiteboardStore((s) => s.stale);
  const picking = useWhiteboardUi((s) => s.picking);
  const setPicking = useWhiteboardUi((s) => s.setPicking);
  const root = useFolioStore((s) => s.folio?.root);
  const projectPath = project?.path ?? null;
  const open = path !== null && boardProject === projectPath;
  const asked = useRef<string | null>(null);

  // A Project's lens with no Whiteboard open shows the one it had, or its newest. Nothing is
  // made here: a Whiteboard comes into being with the first idea.
  useEffect(() => {
    if (!projectPath || open || naming) return;
    const key = `${projectPath}`;
    if (asked.current === key) return;
    asked.current = key;
    void (async () => {
      await useWhiteboardStore.getState().refresh(projectPath);
      const remembered = useDeskStore.getState().whiteboards[whiteboardKey(root, projectPath)];
      const chosen = chooseWhiteboard(useWhiteboardStore.getState().list, remembered);
      // Not if something has happened while the list was being read: a name is being asked for,
      // or another Whiteboard has been opened.
      const now = useWhiteboardStore.getState();
      if ("open" in chosen && !now.path && !now.naming) await now.open(chosen.open);
      asked.current = null;
    })();
  }, [projectPath, open, naming, root]);

  // What is unsaved is written as the lens goes, and what is half typed on a card is finished.
  useEffect(
    () => () => {
      const board = useWhiteboardStore.getState();
      if (board.editing) board.setEditing(null);
      void board.save();
      useWhiteboardUi.getState().setPicking(false);
    },
    [],
  );

  // The empty canvas is the capture field: it has the keys from the moment it is shown.
  // (Only once the Project's Whiteboards have been read, and there are none: until then there
  // may be one on its way in.)
  const none = useWhiteboardStore((s) => s.listOf === projectPath && s.list.length === 0);
  const empty = !open && none;
  useEffect(() => {
    if (!empty || naming) return;
    // After the field, which is mounted beside this and registers itself in its own effect.
    const frame = requestAnimationFrame(() => focusCapture());
    return () => cancelAnimationFrame(frame);
  }, [empty, naming]);

  if (!project) return null;

  if (!open) {
    if (!none) return <div className={styles.empty} data-testid="whiteboard-loading" />;
    return (
      <div className={styles.empty} data-testid="whiteboard-empty">
        <h2 className={styles.emptyTitle}>Start anywhere</h2>
        <p className={styles.emptyNote}>
          Type an idea and press Return. The first one makes a Whiteboard called Ideas in this
          Project, and every idea you capture, from any lens, lands on it.
        </p>
        <div className={styles.hints}>
          <span>↩ adds an idea</span>
          <span>⇥ adds it, and links the next</span>
          <span>Drag a note in from the Browser</span>
        </div>
      </div>
    );
  }

  return (
    <div className={wb.screen} data-testid="whiteboard-screen">
      {stale ? (
        <div className={wb.stale} role="alert" data-testid="whiteboard-stale">
          <span>
            This Whiteboard was changed somewhere else while you were working on it. Nothing has
            been written over.
          </span>
          <button
            type="button"
            className={wb.tool}
            onClick={() => {
              void useWhiteboardStore.getState().reload();
              focusStage();
            }}
            data-testid="whiteboard-reload"
          >
            Reload
          </button>
          <button
            type="button"
            className={wb.toolOn}
            onClick={() => {
              void useWhiteboardStore.getState().keepMine();
              focusStage();
            }}
            data-testid="whiteboard-keep-mine"
          >
            Keep mine
          </button>
        </div>
      ) : null}
      <div className={wb.body}>
        <WhiteboardStage />
        {picking ? (
          <NotePicker
            onClose={() => {
              setPicking(false);
              focusStage();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
