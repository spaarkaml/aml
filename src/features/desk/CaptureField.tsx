import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { commandRegistry, formatShortcut } from "@/features/commands/registry";
import { useProjectStore } from "@/features/project/store";
import { focusStage, stageShown } from "@/features/whiteboard/focus";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { anchorOf } from "./boardSelection";
import { type Captured, captureIdea, type LinkFrom } from "./capture";
import styles from "./capture.module.css";
import { lensFor } from "./lenses";
import { boardRef } from "./selection";
import { useDeskStore } from "./store";

/** Typing one of these is typing, and none of them starts a capture. */
const FIELDS = "input, textarea, select, [contenteditable='true'], [contenteditable='']";

/** The field, so that whoever wants the keyboard in it can have it. */
let field: HTMLInputElement | null = null;

/** Puts the caret in the capture field, if the Desk has one on screen. */
export function focusCapture(): boolean {
  if (!field) return false;
  field.focus();
  return true;
}

/**
 * The capture field (WP-5.12 A), at the foot of the Desk's centre in every lens.
 *
 * It does one thing: a line typed here is an idea on a Whiteboard. Return adds it under the
 * selected card, or at the next free place; Tab adds it and says the next is linked from it,
 * so a chain of thought is type, Tab, type, Tab. The field stays focused for the next.
 * With nothing selected and nothing focused, typing anywhere starts it, and the letter that
 * started it is the first one in the field.
 */
export function CaptureField() {
  const project = useProjectStore((s) => s.project);
  const stored = useDeskStore((s) => s.lens);
  const lens = lensFor(project, stored);
  const [text, setText] = useState("");
  // What the next line is to be linked from: a promise, because a quick Tab-and-type points
  // at an idea that is still being made. `linked` is the same fact once it is known, for
  // saying so.
  const armed = useRef<Promise<LinkFrom | null> | null>(null);
  const [linked, setLinked] = useState<LinkFrom | null>(null);
  const [done, setDone] = useState<Captured | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = lens?.id === "whiteboard";

  useEffect(() => {
    field = input.current;
    return () => {
      if (field === input.current) field = null;
    };
  }, []);

  // Typing with nothing selected and no field focused is capturing. The letter is put in the
  // field by hand rather than left to the browser to deliver to a field that did not have the
  // focus yet when the key went down.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || e.key === " ") return;
      if (useDeskStore.getState().selection.length > 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(FIELDS)) return;
      if (document.querySelector('[role="menu"], [role="dialog"], [aria-modal="true"]')) return;
      e.preventDefault();
      const key = e.key;
      input.current?.focus();
      setText((was) => was + key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!project) return null;
  const tab = commandRegistry.shortcutOf("desk.capture");

  const arm = (next: Promise<LinkFrom | null> | null) => {
    armed.current = next;
    setLinked(null);
    void next?.then((to) => {
      if (armed.current === next) setLinked(to);
    });
  };

  const add = (line: string, from: Promise<LinkFrom | null> | null): Promise<Captured | null> => {
    const made = captureIdea(project.path, line, from);
    // In the Whiteboard's own lens it is there to be seen; anywhere else, it says where.
    void made.then((m) => setDone(m && !shown ? m : null));
    return made;
  };

  const onKeyDown = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const line = text;
      if (!line.trim()) return;
      const from = armed.current;
      setText("");
      arm(null);
      await add(line, from);
    } else if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey) {
      const line = text;
      if (line.trim()) {
        e.preventDefault();
        const from = armed.current;
        setText("");
        arm(null);
        const made = add(line, from);
        arm(made.then((m) => (m ? { path: m.path, id: m.id } : null)));
        await made;
        return;
      }
      // Nothing typed: the next one will be linked from the card selected now, if there is one.
      const board = useWhiteboardStore.getState();
      const anchor =
        board.path && board.project
          ? anchorOf(board.doc, board.project, board.path, useDeskStore.getState().selection)
          : undefined;
      if (!anchor || !board.path) return;
      e.preventDefault();
      arm(Promise.resolve({ path: board.path, id: anchor.id }));
    } else if (e.key === "Escape") {
      // Back out one thing at a time: what is typed, then what is armed, then the field.
      e.preventDefault();
      e.stopPropagation();
      if (text) setText("");
      else if (armed.current) arm(null);
      else {
        input.current?.blur();
        if (shown && stageShown()) focusStage();
      }
    }
  };

  const linkedFrom = linked
    ? useWhiteboardStore.getState().doc.nodes.find((n) => n.id === linked.id)
    : undefined;

  return (
    <div className={styles.bar} data-desk-capture data-testid="capture">
      <div className={styles.row}>
        <input
          ref={input}
          className={styles.field}
          value={text}
          placeholder="Capture an idea…"
          aria-label="Capture an idea"
          autoComplete="off"
          spellCheck
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => void onKeyDown(e)}
          onBlur={() => arm(null)}
          data-testid="capture-field"
        />
        <span className={styles.keys}>
          {text.trim() ? "↩ adds · ⇥ adds, and the next is linked from it" : "↩ adds an idea"}
          {tab ? ` · ${formatShortcut(tab)} focuses` : ""}
        </span>
      </div>
      <div className={styles.say} aria-live="polite" data-testid="capture-note">
        {linked ? (
          <span data-testid="capture-link">
            The next one is linked from “{linkedFrom?.text.split("\n")[0] || "this card"}”.
          </span>
        ) : done ? (
          <>
            <span>Added to the Whiteboard “{done.name}”.</span>
            <button
              type="button"
              className={styles.show}
              onClick={() => {
                useDeskStore.getState().setLens("whiteboard");
                useDeskStore.getState().select(boardRef("idea", done.path, done.id));
                setDone(null);
              }}
              data-testid="capture-show"
            >
              Show
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
