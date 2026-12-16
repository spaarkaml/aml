import { useCallback, useEffect, useMemo, useRef } from "react";
import { type BoardStage, DiagramStage, isField } from "@/features/diagram/DiagramStage";
import type { View } from "@/features/diagram/editing";
import { GRID, type MarkTone, NOTE_CARD } from "@/features/diagram/model";
import { only, type Selection } from "@/features/diagram/selection";
import { useFolioStore } from "@/features/folio/store";
import { cameraKey, useCamerasStore } from "./cameras";
import { missingOf } from "./facts";
import { stageIs } from "./focus";
import type { Direction } from "./navigate";
import { SelectionBar } from "./SelectionBar";
import { below } from "./spots";
import { lookAt, useWhiteboardStore } from "./store";
import styles from "./Whiteboard.module.css";

/** What a Binder row carries when it is dragged (`BinderPanel`): its path in the Project. */
const BINDER_DRAG = "application/x-aml-binder";

const ARROWS: Record<string, { direction: Direction; dx: number; dy: number }> = {
  ArrowLeft: { direction: "left", dx: -1, dy: 0 },
  ArrowRight: { direction: "right", dx: 1, dy: 0 },
  ArrowUp: { direction: "up", dx: 0, dy: -1 },
  ArrowDown: { direction: "down", dx: 0, dy: 1 },
};
/** How long the view has to hold still before where it is is written down. */
const CAMERA_MS = 300;

/**
 * The Whiteboard itself (WP-7.7): the diagram's stage with no page, the open Whiteboard's
 * store behind it, and the keys.
 *
 * It fills whatever it is put in and assumes nothing about that: today the Whiteboard's own
 * screen, later a column of the Desk with panels either side. Everything it needs comes from
 * `useWhiteboardStore`, so mounting it is all there is to showing a Whiteboard.
 *
 * The keys are a keyboard-first way to think out loud: type and an idea begins; Return ends
 * it and begins the next beneath; Tab ends it and begins one linked from it. The arrows walk
 * from card to card, and ⌥ with them nudges instead — the other way round from the note's
 * diagram editor, where the shapes are few and placing them is the work.
 */
export function WhiteboardStage() {
  const path = useWhiteboardStore((s) => s.path);
  const doc = useWhiteboardStore((s) => s.doc);
  const facts = useWhiteboardStore((s) => s.facts);
  const root = useFolioStore((s) => s.folio?.root);
  const panel = useRef<HTMLDivElement>(null);
  /** The view as the stage last said it, for turning a pointer's place into the drawing's. */
  const seen = useRef<View | null>(null);
  const missing = useMemo(() => missingOf(doc, facts), [doc, facts]);

  // Where the view is, remembered for this Whiteboard on this device once it has held still.
  const key = path ? cameraKey(root, path) : null;
  const pending = useRef<{ key: string; view: View; timer: ReturnType<typeof setTimeout> } | null>(
    null,
  );
  const settle = useCallback(() => {
    const waiting = pending.current;
    if (!waiting) return;
    clearTimeout(waiting.timer);
    pending.current = null;
    useCamerasStore.getState().remember(waiting.key, waiting.view);
  }, []);
  const onView = useCallback(
    (view: View) => {
      const box = panel.current?.getBoundingClientRect();
      if (box?.width) {
        lookAt({
          x: (box.width / 2 - view.x) / view.scale,
          y: (box.height / 2 - view.y) / view.scale,
        });
      }
      seen.current = view;
      if (!key) return;
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = { key, view, timer: setTimeout(settle, CAMERA_MS) };
    },
    [key, settle],
  );
  // Leaving, or turning to another Whiteboard: what was seen last is what is remembered.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is what it is settled for
  useEffect(() => settle, [key, settle]);

  const board = useMemo<BoardStage>(() => ({ missing, onView }), [missing, onView]);

  /** A Binder row dragged onto the canvas becomes that Note's card where it is let go. */
  const accepts = (e: React.DragEvent) => e.dataTransfer.types.includes(BINDER_DRAG);
  const onDrop = (e: React.DragEvent) => {
    if (!accepts(e)) return;
    e.preventDefault();
    const s = useWhiteboardStore.getState();
    const rel = e.dataTransfer.getData(BINDER_DRAG);
    const box = panel.current?.getBoundingClientRect();
    // A part is a folder, and has no card: only a document or a story-bible Note does.
    if (!s.project || !box || !rel.endsWith(".md")) return;
    const view = seen.current;
    const at = view
      ? {
          x: (e.clientX - box.left - view.x) / view.scale - NOTE_CARD.w / 2,
          y: (e.clientY - box.top - view.y) / view.scale - NOTE_CARD.h / 2,
        }
      : undefined;
    s.placeNote(`${s.project}/${rel}`, at);
  };

  // A Whiteboard that has just opened has the keys: the first thing typed is an idea. Unless the
  // Desk's capture field has them — the first Return there is what made this Whiteboard, and
  // the next line is being typed into the field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each Whiteboard opened
  useEffect(() => {
    if (document.activeElement?.closest("[data-desk-capture]")) return;
    panel.current?.focus();
  }, [path]);
  useEffect(() => {
    stageIs(panel.current);
    return () => stageIs(null);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    // A menu or a picker opened from here has its own keys, Escape among them.
    if (e.target instanceof Element && e.target.closest('[role="menu"], [role="dialog"]')) return;
    const s = useWhiteboardStore.getState();
    const typing = isField(e.target);
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    // What is handled here is the Whiteboard's and nobody else's; what is not goes on to the
    // app, so the palette and every other shortcut still answer from a Whiteboard.
    const took = () => {
      e.preventDefault();
      e.stopPropagation();
    };

    if (e.key === "Escape") {
      // One thing at a time, innermost first. With nothing left to back out of the event is
      // let go, and it closes the screen the Whiteboard is on.
      if (typing) {
        took();
        (e.target as HTMLElement).blur();
        if (s.editing) s.setEditing(null);
        panel.current?.focus();
      } else if (s.linking) {
        took();
        s.setLinking(null);
      } else if (s.tool !== "select") {
        took();
        s.setTool("select");
      } else if (s.selection.length > 0) {
        took();
        s.select([]);
      }
      return;
    }
    if (mod && key === "z") {
      took();
      if (e.shiftKey) s.redo();
      else s.undo();
      return;
    }
    if (typing) {
      // Enter finishes a one-line field in the bar under the stage. A card's own text is the
      // stage's: there Return and Tab go on to the next card.
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
        took();
        e.target.blur();
        panel.current?.focus();
      }
      return;
    }
    // A button under the stage keeps its own Enter and Space.
    if (e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
    if (mod && key === "d") {
      took();
      s.duplicateSelected();
      return;
    }
    if (mod && key === "a") {
      took();
      const all: Selection = [
        ...s.doc.groups.map((g) => ({ kind: "group" as const, id: g.id })),
        ...s.doc.nodes.map((n) => ({ kind: "node" as const, id: n.id })),
      ];
      s.select(all);
      return;
    }
    const arrow = ARROWS[e.key];
    if (arrow && !mod) {
      took();
      if (e.altKey) {
        const step = e.shiftKey ? GRID * 5 : GRID;
        s.nudge(arrow.dx * step, arrow.dy * step);
      } else s.step(arrow.direction);
      return;
    }
    if (mod || e.altKey) return;
    if (e.key === "Backspace" || e.key === "Delete") {
      took();
      s.removeSelected();
      return;
    }
    const sole = only(s.selection, "node");
    const card = sole ? s.doc.nodes.find((n) => n.id === sole) : undefined;
    if (e.key === "Enter") {
      if (!card) return;
      took();
      if (card.ref !== undefined) s.openNode(card.id);
      else s.setEditing(card.id);
      return;
    }
    if (e.key === "Tab") {
      // From a card, Tab starts an idea linked from it; with nothing chosen it is the
      // ordinary Tab, on to the next control.
      if (!card || e.shiftKey) return;
      took();
      s.startIdea(
        undefined,
        card.id,
        "",
        card.kind === "idea" ? (card.tone as MarkTone) : undefined,
      );
      return;
    }
    if (e.key.length === 1 && e.key !== " " && !e.nativeEvent.isComposing) {
      // A key that arrives before the new idea's field has the caret still belongs to it.
      const open = s.editing ? s.doc.nodes.find((n) => n.id === s.editing) : undefined;
      if (open) {
        took();
        s.patchNode(open.id, { text: open.text + e.key }, `text:node:${open.id}`);
        return;
      }
      // With nothing selected, typing is capturing (WP-5.12 A): the Desk's field has it, so
      // it is left to go on. With something selected it starts an idea under that card.
      if (s.selection.length === 0) return;
      took();
      s.startIdea(card ? below(s.doc, card) : undefined, undefined, e.key);
    }
  };

  if (!path) return null;
  return (
    <div
      ref={panel}
      className={styles.stage}
      data-diagram-panel
      data-testid="whiteboard-panel"
      // Space here is the pan, not the Desk's Peek.
      data-own-space=""
      role="application"
      aria-label="Whiteboard"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        if (accepts(e)) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      <DiagramStage store={useWhiteboardStore} board={board} />
      <SelectionBar />
    </div>
  );
}
