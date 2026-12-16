import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useCallback, useEffect, useMemo } from "react";
import { BoundingPrompt } from "@/features/boundings/BoundingPrompt";
import { useConflictsStore } from "@/features/conflicts/store";
import { LinkMenu } from "@/features/links/LinkMenu";
import { SpellMenu } from "@/features/spell/SpellMenu";
import { useWritingStore } from "@/features/writing/store";
import type { PmNode } from "@/lib/markdown";
import { EditorMenu } from "./EditorMenu";
import { setActiveEditor, stampEditor, takeCaretPlace } from "./editorRef";
import { amlExtensions } from "./extensions";
import styles from "./NoteEditor.module.css";
import { handleDrop, handlePaste } from "./paste";
import type { EditorPlace } from "./place";
import { SelectionToolbar } from "./SelectionToolbar";
import { SlashMenu } from "./SlashMenu";
import { useEditorStore } from "./store";
import { TableMenu } from "./TableMenu";

/**
 * The one editor, wherever it is (`EditorSlot.tsx` moves it between places without making it
 * again). On the Desk (WP-5.12) the selected Note is loaded here so that its card and the
 * Context panel can edit it through the editor — one writer, one undo history — and it is
 * shown compact in that panel; the same instance, undo history and caret and all, comes to
 * the centre when the Note is opened on the Page.
 *
 * `place` is null while there is nowhere to show it (the Desk with its Context panel put
 * away): mounted and loaded, out of sight and out of the keyboard's way.
 */
export function NoteEditor({ place }: { place: EditorPlace | null }) {
  const dormant = place === null;
  const compact = place === "compact";
  const path = useEditorStore((s) => s.path);
  const doc = useEditorStore((s) => s.doc);
  const docVersion = useEditorStore((s) => s.docVersion);
  const changed = useEditorStore((s) => s.changed);
  const conflict = useEditorStore((s) => s.conflict);
  const reload = useEditorStore((s) => s.reloadFromDisk);
  const overwrite = useEditorStore((s) => s.overwriteDisk);
  const error = useEditorStore((s) => s.error);
  // Focus, Typewriter and Zen are the Page's: a narrow panel has no page to keep still.
  const typewriter = useWritingStore((s) => s.typewriter) && place === "page";
  const setAside = useConflictsStore((s) => s.list.find((c) => c.original === path) ?? null);

  // Stable options: Tiptap re-applies changed options on every render, so fresh objects here
  // (extensions, editorProps, callbacks) would churn the view while the user types.
  const extensions = useMemo(() => amlExtensions(), []);
  const editorProps = useMemo(
    () => ({
      attributes: { class: styles.prose ?? "", spellcheck: "false", lang: "en-AU" },
      handlePaste,
      handleDrop,
    }),
    [],
  );
  const onUpdate = useCallback(
    ({ editor: e }: { editor: { getJSON: () => unknown } }) => changed(e.getJSON() as PmNode),
    [changed],
  );

  // The editor is (re)created with its content whenever the note or its on-disk version
  // changes. Loading content after mount (setContent in an effect) proved racy: it could
  // land after the user's first click and move the caret. No timer-based autofocus either.
  // `initial` is frozen per (path, docVersion): the live `doc` changes on every keystroke and
  // must not be handed to Tiptap as `content` or it would reset the view while typing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: docVersion is the reload signal; doc is read only when it changes
  const initial = useMemo(() => doc, [path, docVersion]);
  // Stamped as it is made, from the same render its content came from, so that anything
  // editing "the open note" can tell this instance from the one a moment out of date.
  const onBeforeCreate = useCallback(
    ({ editor: e }: { editor: Editor }) => stampEditor(e, path, docVersion),
    [path, docVersion],
  );
  const editor = useEditor(
    {
      extensions,
      content: initial,
      autofocus: false,
      editorProps,
      onUpdate,
      onBeforeCreate,
    },
    [path, docVersion],
  );

  useEffect(() => {
    setActiveEditor(editor);
    return () => setActiveEditor(null);
  }, [editor]);

  // Out of sight is out of the keyboard's way too: a focused editor that is hidden would go
  // on taking the Desk's arrow keys, ⌘↩ and Escape for text editing.
  useEffect(() => {
    if (dormant && editor && !editor.isDestroyed && editor.view.hasFocus()) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }, [dormant, editor]);

  // The Page takes the focus when the editor is put in it, and the compact editor never does:
  // on the Desk it is what is selected that has the keyboard. The caret goes where the editor
  // already has it — the top for a Note just opened, wherever it was left for one carried over
  // from the Desk's panel — or the end, for a Daily note, which is opened to add to.
  // Focusing before the view is in the document leaves ProseMirror ignoring later mouse
  // selections, so this waits for a place on screen (the slot has put the editor there by
  // now) and runs after `EditorContent` has mounted the view. No timer-based autofocus.
  useEffect(() => {
    // Only once there is an editor to tell: asking where the caret goes uses the request up.
    if (!editor || place !== "page") return;
    // Do not steal focus from a text field the user is already typing in (e.g. the
    // Browser's inline rename that opens together with a new note).
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    const wanted = takeCaretPlace();
    if (wanted === "end") editor.commands.focus("end", { scrollIntoView: true });
    else editor.commands.focus(null, { scrollIntoView: false });
  }, [editor, place]);

  if (!path) return null;

  return (
    <div
      className={[
        styles.page,
        typewriter ? styles.typewriter : "",
        compact ? styles.compact : "",
      ]
        .filter(Boolean)
        .join(" ")}
      // The Typewriter scroller finds its container by this marker. Only the Page scrolls the
      // editor itself; the compact one grows, and the panel round it scrolls.
      data-scroll={compact ? undefined : "editor"}
      data-place={place ?? undefined}
      data-testid="note-editor"
      hidden={dormant}
    >
      <BoundingPrompt />
      {conflict ? (
        <div className={styles.banner} role="alert">
          <span>
            This note changed on disk, so your edits have not been saved. Saving stays paused until
            you choose.
          </span>
          <button
            type="button"
            onClick={() => void useConflictsStore.getState().compareEditor()}
            data-testid="compare-disk"
          >
            Compare
          </button>
          <button type="button" onClick={reload}>
            Discard mine and reload
          </button>
          <button type="button" onClick={overwrite}>
            Keep mine and overwrite
          </button>
        </div>
      ) : null}
      {setAside && !conflict ? (
        <div className={styles.banner} role="status" data-testid="note-conflict-banner">
          <span>
            This note was also changed on another computer before they had synced, and that version
            was set aside.
          </span>
          <button
            type="button"
            onClick={() => {
              const c = useConflictsStore.getState();
              c.setOpen(true);
              void c.select(setAside);
            }}
          >
            Compare
          </button>
        </div>
      ) : null}
      {error ? (
        <div className={styles.banner} role="alert">
          {error}
        </div>
      ) : null}
      {editor ? <TableMenu editor={editor} /> : null}
      {editor ? <SelectionToolbar editor={editor} /> : null}
      {editor ? <SlashMenu editor={editor} /> : null}
      {editor ? <LinkMenu editor={editor} /> : null}
      {editor ? <SpellMenu editor={editor} /> : null}
      <EditorMenu />
      <EditorContent editor={editor} className={styles.content} />
    </div>
  );
}
