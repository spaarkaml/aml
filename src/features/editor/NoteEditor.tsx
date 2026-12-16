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
import { setActiveEditor, setEditorDormant, stampEditor, takeCaretPlace } from "./editorRef";
import { amlExtensions } from "./extensions";
import styles from "./NoteEditor.module.css";
import { handleDrop, handlePaste } from "./paste";
import { SelectionToolbar } from "./SelectionToolbar";
import { SlashMenu } from "./SlashMenu";
import { useEditorStore } from "./store";
import { TableMenu } from "./TableMenu";

/**
 * The one editor. `dormant` keeps it mounted but out of sight and out of the way: on the Desk
 * (WP-5.12) the selected Note is loaded here so that its card and the Context panel can edit
 * it through the editor — one writer, one undo history — while a lens has the centre. The
 * same instance comes forward, undo history and all, when the Note is opened on the Page.
 */
export function NoteEditor({ dormant = false }: { dormant?: boolean }) {
  const path = useEditorStore((s) => s.path);
  const doc = useEditorStore((s) => s.doc);
  const docVersion = useEditorStore((s) => s.docVersion);
  const changed = useEditorStore((s) => s.changed);
  const conflict = useEditorStore((s) => s.conflict);
  const reload = useEditorStore((s) => s.reloadFromDisk);
  const overwrite = useEditorStore((s) => s.overwriteDisk);
  const error = useEditorStore((s) => s.error);
  const typewriter = useWritingStore((s) => s.typewriter);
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

  useEffect(() => {
    setEditorDormant(dormant);
    return () => setEditorDormant(false);
  }, [dormant]);

  // Out of sight is out of the keyboard's way too: a focused editor that is hidden would go
  // on taking the Desk's arrow keys, ⌘↩ and Escape for text editing.
  useEffect(() => {
    if (dormant && editor && !editor.isDestroyed && editor.view.hasFocus()) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }, [dormant, editor]);

  // Focus once per editor instance, after EditorContent has mounted the view (child effects
  // run first). Focusing earlier — in `onCreate` or a layout effect, before the view is in
  // the document — left ProseMirror ignoring later mouse selections.
  // A dormant editor never takes the focus: it is whatever is selected on the Desk that has
  // it. It is focused when it comes forward instead, which is why `dormant` is a dependency.
  useEffect(() => {
    if (dormant) return;
    // Do not steal focus from a text field the user is already typing in (e.g. the
    // Browser's inline rename that opens together with a new note).
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    // Only once there is an editor to tell: asking where the caret goes uses the request up.
    if (!editor) return;
    const place = takeCaretPlace();
    editor.commands.focus(place, { scrollIntoView: place === "end" });
  }, [editor, dormant]);

  if (!path) return null;

  return (
    <div
      className={typewriter ? `${styles.page} ${styles.typewriter}` : styles.page}
      // The Typewriter scroller finds its container by this marker.
      data-scroll="editor"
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
