import { editorHolding } from "@/features/editor/editorRef";
import { ALLOW_FRONT_MATTER_REMOVAL } from "@/features/editor/extensions/aml-nodes";
import { useEditorStore } from "@/features/editor/store";
import { coerce, type Field, parseFields, patchYaml } from "./frontmatter";

/** The open note's front matter, as written. Empty when it has none. */
export function currentYaml(): string {
  const doc = useEditorStore.getState().doc;
  const first = doc?.content[0];
  return first?.type === "frontMatter" ? String(first.attrs?.yaml ?? "") : "";
}

/**
 * Writes YAML into the front-matter node, creating or removing it as needed. Everything that
 * edits a note's properties goes through here — the Properties panel and the Goals section —
 * so a property is set one way and the editor's undo stack sees one kind of change.
 */
export function applyYaml(yaml: string): void {
  // Only into an editor that holds the note the store says is open: see `editorHolding`.
  const { path, docVersion } = useEditorStore.getState();
  const editor = editorHolding(path, docVersion);
  if (!editor) return;
  const { state } = editor;
  const first = state.doc.firstChild;
  const tr = state.tr.setMeta(ALLOW_FRONT_MATTER_REMOVAL, true);
  const type = state.schema.nodes.frontMatter;
  if (!type) return;
  if (first?.type.name === "frontMatter") {
    if (yaml === "") tr.delete(0, first.nodeSize);
    else tr.setNodeMarkup(0, type, { yaml });
  } else if (yaml !== "") {
    tr.insert(0, type.create({ yaml }));
  }
  editor.view.dispatch(tr);
}

/** Makes the open note's properties be `next`, leaving the lines of those unchanged alone. */
export function applyFields(next: Field[]): void {
  applyYaml(patchYaml(currentYaml(), next));
}

/** True when `path` is the note in the live editor, so its properties can be set through it. */
export function isLoaded(path: string): boolean {
  const { path: open, docVersion } = useEditorStore.getState();
  return open === path && editorHolding(open, docVersion) !== null;
}

/**
 * Sets front-matter keys of the open note through the editor — the path the Properties panel
 * takes — so however many keys it is, it is one undo step, the ordinary save writes it, and
 * there is no second writer racing the editor for the file. An empty value removes the key.
 *
 * This is how a card is edited when its Note is the one in the editor (WP-5.12): on the Desk
 * that is the selected Note, and a write from anywhere else would change the file under the
 * editor and be reported back to the writer as a conflict with themselves.
 */
export function setProperties(patch: Record<string, string | string[] | undefined>): void {
  const fields = parseFields(currentYaml());
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const empty = Array.isArray(value) ? value.length === 0 : value.trim() === "";
    const at = fields.findIndex((f) => f.key === key);
    // A plain number typed into a cell is a number in the file, as it is when Rust writes it
    // (`target_words: 2000`, not `target_words: "2000"`), so Goals and a sort both read it.
    const plain = Array.isArray(value) ? null : coerce("text", value);
    const next = Array.isArray(value)
      ? { key, value, kind: "list" as const }
      : typeof plain === "number"
        ? { key, value: plain, kind: "number" as const }
        : { key, value: value.trim(), kind: "text" as const };
    if (empty) {
      if (at === -1) continue;
      fields.splice(at, 1);
    } else if (at === -1) fields.push(next);
    else fields[at] = next;
    changed = true;
  }
  if (changed) applyFields(fields);
}

/** One key of the open note; see `setProperties`. */
export function setProperty(key: string, value: string | string[]): void {
  setProperties({ [key]: value });
}
