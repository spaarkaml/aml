import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { KINDS, type NodeKind } from "@/features/diagram/model";
import { useEditorStore } from "@/features/editor/store";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useProjectStore } from "@/features/project/store";
import { useViewsStore } from "@/features/views/store";
import { focusStage } from "./focus";
import { NotePicker } from "./NotePicker";
import { lookingAt, useWhiteboardStore } from "./store";
import styles from "./Whiteboard.module.css";
import { WhiteboardStage } from "./WhiteboardStage";

/**
 * A Whiteboard as a screen of its own (WP-7.7): its name, the few things that are about the
 * whole of it, and the stage. This is where a Whiteboard lives until the Desk has a place
 * for one; the stage and its store are what will move there, and this file is what will not.
 *
 * There is no Save. What it says instead is whether what you see is on disk.
 */
export function WhiteboardScreen() {
  const path = useWhiteboardStore((s) => s.path);
  const naming = useWhiteboardStore((s) => s.naming);
  const name = useWhiteboardStore((s) => s.name);
  const mtime = useWhiteboardStore((s) => s.mtime);
  const dirty = useWhiteboardStore((s) => s.dirty);
  const saving = useWhiteboardStore((s) => s.saving);
  const error = useWhiteboardStore((s) => s.error);
  const stale = useWhiteboardStore((s) => s.stale);
  const tool = useWhiteboardStore((s) => s.tool);
  const notePath = useEditorStore((s) => s.path);
  const noteVersion = useEditorStore((s) => s.docVersion);
  const projectScreen = useProjectStore((s) => (s.project ? s.screen : null));
  const viewOpen = useViewsStore((s) => s.view !== null);
  const [renaming, setRenaming] = useState(false);
  const [armed, setArmed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [shapes, setShapes] = useState<{ x: number; y: number } | null>(null);
  const board = () => useWhiteboardStore.getState();

  // Opening a note, a Project screen or a View is how you leave: the page shows one thing.
  // Only a note being *opened* counts — read into the editor, which is when `docVersion`
  // moves. Renaming the note that is open behind the Whiteboard changes its path too, and
  // nobody has gone anywhere.
  const was = useRef({ notePath, noteVersion, projectScreen, viewOpen });
  useEffect(() => {
    const before = was.current;
    was.current = { notePath, noteVersion, projectScreen, viewOpen };
    const left =
      (notePath !== null && notePath !== before.notePath && noteVersion !== before.noteVersion) ||
      (projectScreen !== null && projectScreen !== before.projectScreen) ||
      (viewOpen && !before.viewOpen);
    if (left) void useWhiteboardStore.getState().close();
  }, [notePath, noteVersion, projectScreen, viewOpen]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another Whiteboard starts with nothing open over it
  useEffect(() => {
    setRenaming(false);
    setArmed(false);
    setPicking(false);
    setShapes(null);
  }, [path]);

  if (!path && !naming) return null;

  const shapeItems: MenuItem[] = [
    ...(Object.keys(KINDS) as NodeKind[]).map((kind) => ({
      label: KINDS[kind].label,
      // Picked up, then set down with one press on the Whiteboard.
      run: () => board().setTool(kind),
    })),
    {
      label: "Round grouping",
      run: () => {
        const at = lookingAt();
        board().placeGroup("circle", at.x, at.y);
      },
    },
  ];

  const state = error
    ? error
    : saving
      ? "Saving…"
      : dirty
        ? "Edited"
        : mtime === null
          ? "Nothing on it yet"
          : "Saved";

  return (
    <div className={styles.screen} data-testid="whiteboard-screen">
      <header className={styles.head}>
        {naming && !path ? (
          <InlineField
            label="Name of the new Whiteboard"
            placeholder="Name this Whiteboard"
            testId="whiteboard-name-field"
            className={styles.nameField}
            onCommit={async (typed) => {
              await board().create(naming, typed);
            }}
            onCancel={() => void board().close()}
          />
        ) : renaming ? (
          <InlineField
            initial={name}
            label="Name of this Whiteboard"
            testId="whiteboard-rename-field"
            className={styles.nameField}
            onCommit={async (typed) => {
              await board().rename(typed);
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <button
            type="button"
            className={styles.name}
            onClick={() => setRenaming(true)}
            title="Rename this Whiteboard"
            data-testid="whiteboard-name"
          >
            {name}
          </button>
        )}
        {path ? (
          <span
            className={error ? styles.stateError : styles.state}
            data-testid="whiteboard-state"
            aria-live="polite"
          >
            {state}
          </span>
        ) : null}
        <div className={styles.spacer} />
        {path ? (
          <>
            <button
              type="button"
              className={picking ? styles.toolOn : styles.tool}
              // Before the press takes focus, so the picker's own "pressed elsewhere" does
              // not close it and this open it again.
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setPicking((open) => !open)}
              data-testid="whiteboard-place-note"
            >
              Place a Note…
            </button>
            <button
              type="button"
              className={styles.tool}
              onClick={() => {
                board().addFrame();
                focusStage();
              }}
              title="A named region that moves with what stands in it"
              data-testid="whiteboard-frame"
            >
              Frame
            </button>
            <button
              type="button"
              className={tool === "select" ? styles.tool : styles.toolOn}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                setShapes({ x: box.left, y: box.bottom + 4 });
              }}
              title="Every shape the diagram editor has"
              data-testid="whiteboard-shapes"
            >
              {tool === "select" || tool === "idea" ? "Shapes" : `Placing: ${KINDS[tool].label}`}
            </button>
            <button
              type="button"
              className={styles.tool}
              onClick={() => {
                board().fitToView();
                focusStage();
              }}
              title="Show everything on this Whiteboard"
              data-testid="whiteboard-fit"
            >
              <Icon name="fit" size={14} />
            </button>
            <button
              type="button"
              className={armed ? styles.danger : styles.tool}
              onClick={() => (armed ? void board().trash() : setArmed(true))}
              onBlur={() => setArmed(false)}
              data-testid="whiteboard-trash"
            >
              {armed ? "Move this Whiteboard to the Trash?" : "Move to Trash"}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={styles.close}
          onClick={() => void board().close()}
          aria-label="Close the Whiteboard"
          data-testid="whiteboard-close"
        >
          <Icon name="close" size={14} />
        </button>
      </header>

      {stale ? (
        <div className={styles.stale} role="alert" data-testid="whiteboard-stale">
          <span>
            This Whiteboard was changed somewhere else while you were working on it. Nothing has
            been written over.
          </span>
          <button
            type="button"
            className={styles.tool}
            onClick={() => {
              void board().reload();
              focusStage();
            }}
            data-testid="whiteboard-reload"
          >
            Reload
          </button>
          <button
            type="button"
            className={styles.toolOn}
            onClick={() => {
              void board().keepMine();
              focusStage();
            }}
            data-testid="whiteboard-keep-mine"
          >
            Keep mine
          </button>
        </div>
      ) : null}

      <div className={styles.body}>
        <WhiteboardStage />
        {picking && path ? (
          <NotePicker
            onClose={() => {
              setPicking(false);
              focusStage();
            }}
          />
        ) : null}
      </div>

      {shapes ? (
        <ContextMenu
          x={shapes.x}
          y={shapes.y}
          items={shapeItems}
          onClose={() => {
            setShapes(null);
            focusStage();
          }}
        />
      ) : null}
    </div>
  );
}
