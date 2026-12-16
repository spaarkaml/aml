import { useEffect, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { KINDS, type NodeKind } from "@/features/diagram/model";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useProjectStore } from "@/features/project/store";
import { focusStage } from "@/features/whiteboard/focus";
import { lookingAt, useWhiteboardStore } from "@/features/whiteboard/store";
import wb from "@/features/whiteboard/Whiteboard.module.css";
import type { WhiteboardInfo } from "@/ipc";
import { useWhiteboardUi } from "./whiteboardUi";

const NONE: WhiteboardInfo[] = [];

/**
 * The Whiteboard lens's own controls (WP-5.12 A), in the path bar beside where you are: which
 * Whiteboard, with *New Whiteboard…*, rename and Move to Trash; then Place a Note, Frame,
 * Shapes and Fit; and whether what you see is on disk. There is no Save: it saves itself, and
 * this says so.
 */
export function WhiteboardControls() {
  const project = useProjectStore((s) => s.current);
  const path = useWhiteboardStore((s) => s.path);
  const naming = useWhiteboardStore((s) => s.naming);
  const name = useWhiteboardStore((s) => s.name);
  const mtime = useWhiteboardStore((s) => s.mtime);
  const dirty = useWhiteboardStore((s) => s.dirty);
  const saving = useWhiteboardStore((s) => s.saving);
  const error = useWhiteboardStore((s) => s.error);
  const tool = useWhiteboardStore((s) => s.tool);
  const list = useWhiteboardStore((s) => (s.listOf === project ? s.list : NONE));
  const picking = useWhiteboardUi((s) => s.picking);
  const setPicking = useWhiteboardUi((s) => s.setPicking);
  const [renaming, setRenaming] = useState(false);
  const [armed, setArmed] = useState(false);
  const [which, setWhich] = useState<{ x: number; y: number } | null>(null);
  const [shapes, setShapes] = useState<{ x: number; y: number } | null>(null);
  const board = () => useWhiteboardStore.getState();

  // Another Whiteboard starts with nothing of this one's half-done.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is the signal
  useEffect(() => {
    setRenaming(false);
    setArmed(false);
    setPicking(false);
    setShapes(null);
  }, [path, setPicking]);

  if (!project) return null;

  const items: MenuItem[] = [
    ...list.map((w) => ({
      label: w.name,
      run: () => void board().open(w.path),
    })),
    { label: "New Whiteboard…", run: () => void board().begin(project) },
    ...(path
      ? [
          { label: "Rename…", run: () => setRenaming(true) },
          { label: "Move to Trash…", run: () => setArmed(true), danger: true },
        ]
      : []),
  ];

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
    <>
      {naming && !path ? (
        <InlineField
          label="Name of the new Whiteboard"
          placeholder="Name this Whiteboard"
          testId="whiteboard-name-field"
          className={wb.nameField}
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
          className={wb.nameField}
          onCommit={async (typed) => {
            await board().rename(typed);
            setRenaming(false);
          }}
          onCancel={() => setRenaming(false)}
        />
      ) : (
        <button
          type="button"
          className={wb.tool}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            // Read again as it is asked for: one may have arrived from the other machine.
            void board().refresh(project);
            const box = e.currentTarget.getBoundingClientRect();
            setWhich({ x: box.left, y: box.bottom + 4 });
          }}
          title="Which Whiteboard, a new one, rename, Move to Trash"
          data-testid="whiteboard-name"
        >
          {name || "Whiteboards"}
        </button>
      )}
      {path ? (
        <span
          className={error ? wb.stateError : wb.state}
          data-testid="whiteboard-state"
          aria-live="polite"
        >
          {state}
        </span>
      ) : null}
      {path ? (
        <>
          <button
            type="button"
            className={picking ? wb.toolOn : wb.tool}
            // Before the press takes focus, so the picker's own "pressed elsewhere" does not
            // close it and this open it again.
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setPicking(!picking)}
            data-testid="whiteboard-place-note"
          >
            Place a Note…
          </button>
          <button
            type="button"
            className={wb.tool}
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
            className={tool === "select" ? wb.tool : wb.toolOn}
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
            className={wb.tool}
            onClick={() => {
              board().fitToView();
              focusStage();
            }}
            title="Show everything on this Whiteboard"
            aria-label="Fit everything in view"
            data-testid="whiteboard-fit"
          >
            <Icon name="fit" size={14} />
          </button>
        </>
      ) : null}
      {armed ? (
        <button
          type="button"
          className={wb.danger}
          // The one thing in the bar that is not undone: asked once, and let go of by leaving.
          ref={(el) => el?.focus()}
          onClick={() => {
            setArmed(false);
            void board().trash();
          }}
          onBlur={() => setArmed(false)}
          data-testid="whiteboard-trash"
        >
          Move this Whiteboard to the Trash?
        </button>
      ) : null}
      {which ? (
        <ContextMenu
          x={which.x}
          y={which.y}
          items={items}
          onClose={() => {
            setWhich(null);
          }}
        />
      ) : null}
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
    </>
  );
}
