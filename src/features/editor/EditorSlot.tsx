import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import slot from "./EditorSlot.module.css";
import { NoteEditor } from "./NoteEditor";
import { type EditorPlace, useEditorPlace } from "./place";
import { useEditorStore } from "./store";

/**
 * There is one editor, and it is mounted in one of two places (WP-5.12): in the centre of the
 * Page, and compact in the Desk's Context panel. React cannot move a component between
 * parents without making it again — and a new editor has no undo history and no caret, which
 * is the whole of what carrying a Note from the panel to the Page is meant to keep.
 *
 * So the editor is rendered once, by `EditorHost`, into an element that belongs to no parent
 * (a portal into a node made here), and each place that wants it — an `EditorSlot` — adopts
 * that element while it is mounted. Moving a DOM node is not a remount: React's tree does not
 * change, the editor's view keeps its state, and only its place in the document does.
 */
let host: HTMLDivElement | null = null;

function hostElement(): HTMLDivElement {
  if (!host) {
    host = document.createElement("div");
    host.className = slot.host ?? "";
    host.dataset.editorHost = "";
  }
  return host;
}

/**
 * Renders the editor, wherever it is. Mounted once, in `App`, outside the Shell: the Shell
 * draws a different tree in Zen, and an editor inside it would be made again each time.
 */
export function EditorHost() {
  const path = useEditorStore((s) => s.path);
  const place = useEditorPlace((s) => s.place);
  return path ? createPortal(<NoteEditor place={place} />, hostElement()) : null;
}

/**
 * Where the editor is shown. While this is mounted the editor's element is inside it; when it
 * goes the element is taken out with it — unless another slot has already taken it, which is
 * what happens when the Desk gives way to the Page in one render.
 */
export function EditorSlot({ place }: { place: EditorPlace }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const here = ref.current;
    if (!here) return;
    const el = hostElement();
    el.dataset.place = place;
    here.appendChild(el);
    useEditorPlace.getState().set(place);
    return () => {
      if (el.parentElement !== here) return;
      el.remove();
      delete el.dataset.place;
      useEditorPlace.getState().set(null);
    };
  }, [place]);

  return (
    <div
      ref={ref}
      className={place === "page" ? slot.page : slot.compact}
      data-testid={`editor-slot-${place}`}
    />
  );
}
