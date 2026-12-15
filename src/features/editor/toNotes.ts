import YAML from "yaml";
import { freeName, useFolioStore } from "@/features/folio/store";
import { useProjectStore } from "@/features/project/store";
import { commands } from "@/ipc";
import type { PmNode } from "@/lib/markdown";
import { joinPath, parentDir } from "@/lib/paths";
import { fileNameFor } from "./autoTitle";
import { getActiveEditor } from "./editorRef";
import { useEditorStore } from "./store";

/**
 * Turn a list into notes (WP-5.11).
 *
 * Brainstorming is a list: ten ideas, one a line, some with a thought or two indented under
 * them. Structure is notes — in a Project, cards you can order, put on threads and write up.
 * Getting from one to the other used to be ten trips through *+ Document*. This does it in
 * one step and leaves the list behind as links, so the brainstorm is still the page it was
 * and is now the index of what it produced.
 */

const LISTS = new Set(["bulletList", "orderedList", "taskList"]);

export interface Idea {
  /** Which item of the list this is. */
  index: number;
  title: string;
  /** Whatever was indented under the item, flattened: it becomes the card's synopsis. */
  synopsis: string;
}

function textOf(node: PmNode): string {
  if (node.type === "hardBreak") return " ";
  if (typeof node.text === "string") return node.text;
  return (node.content ?? []).map(textOf).join("");
}

/** The lines of everything nested under an item, in order. */
function nestedLines(node: PmNode, out: string[]): void {
  if (node.type === "paragraph") {
    const line = textOf(node).trim();
    if (line) out.push(line);
    return;
  }
  for (const child of node.content ?? []) nestedLines(child, out);
}

/**
 * What each item of a list would become. An item that is already nothing but a link is
 * skipped — it has been turned into a note before, and doing this twice must not make two.
 */
export function ideasIn(list: PmNode): Idea[] {
  const ideas: Idea[] = [];
  (list.content ?? []).forEach((item, index) => {
    const [first, ...rest] = item.content ?? [];
    if (first?.type !== "paragraph") return;
    const inline = first.content ?? [];
    if (inline.length > 0 && inline.every((n) => n.type === "wikiLink")) return;
    const title = textOf(first).replace(/\s+/g, " ").trim();
    if (!title) return;
    const lines: string[] = [];
    for (const node of rest) nestedLines(node, lines);
    ideas.push({ index, title, synopsis: lines.join("; ") });
  });
  return ideas;
}

/** The markdown a new note starts with: its synopsis, if it was given one, and its title. */
export function noteFor(idea: Idea): string {
  const front = idea.synopsis ? `---\n${YAML.stringify({ synopsis: idea.synopsis })}---\n\n` : "";
  return `${front}# ${idea.title}\n`;
}

/**
 * Where the new documents go in the Binder: straight after the note the list is in when that
 * note is one of the Project's documents, otherwise at the end.
 */
export function orderWith(binder: string[], after: string | null, added: string[]): string[] {
  const rest = binder.filter((rel) => !added.includes(rel));
  const at = after ? rest.indexOf(after) : -1;
  if (at === -1) return [...rest, ...added];
  return [...rest.slice(0, at + 1), ...added, ...rest.slice(at + 1)];
}

/**
 * Makes a note of every item in the list the caret is in, beside the open note, and turns
 * each item into a link to its note. Returns how many notes were made.
 */
export async function listToNotes(): Promise<number> {
  const editor = getActiveEditor();
  const notePath = useEditorStore.getState().path;
  if (!editor || !notePath) return 0;

  // The outermost list around the caret: sub-points belong to their idea, not beside it.
  const { $from } = editor.state.selection;
  let depth = -1;
  for (let d = 1; d <= $from.depth; d++) {
    if (LISTS.has($from.node(d).type.name)) {
      depth = d;
      break;
    }
  }
  if (depth === -1) return 0;
  const listPos = $from.before(depth);
  const ideas = ideasIn($from.node(depth).toJSON() as PmNode);
  if (ideas.length === 0) return 0;

  const dir = parentDir(notePath);
  const folio = useFolioStore.getState();
  const made: Array<{ idea: Idea; path: string; name: string }> = [];
  // Names are settled before anything is written, so two ideas with one title do not collide.
  const taken: string[] = [];
  for (const idea of ideas) {
    const base = fileNameFor(idea.title);
    if (!base) continue;
    let name = freeName(folio.tree, dir, base, ".md");
    for (let n = 2; taken.includes(name.toLowerCase()); n++) name = `${base} ${n}.md`;
    taken.push(name.toLowerCase());
    made.push({ idea, path: joinPath(dir, name), name: name.replace(/\.md$/i, "") });
  }

  const written: typeof made = [];
  for (const m of made) {
    const created = await commands.entryCreateNote(m.path);
    if (created.status !== "ok") continue;
    const text = noteFor({ ...m.idea, title: m.name });
    const saved = await commands.noteWrite(m.path, text, created.data.mtime);
    if (saved.status === "ok") written.push(m);
  }
  if (written.length === 0) return 0;

  // In a Project the new documents follow the note they came from, in the list's order.
  const owner = await commands.projectOfNote(notePath);
  const root = owner.status === "ok" ? owner.data : null;
  if (root) {
    const project = await commands.projectRead(root);
    if (project.status === "ok") {
      const rel = (p: string) => p.slice(root.length + 1);
      const order = orderWith(
        project.data.binder.map((i) => i.rel),
        rel(notePath),
        written.map((m) => rel(m.path)),
      );
      await commands.projectOrder(root, order);
    }
  }

  // Each idea becomes a link to its note, in one step, so one undo puts the list back.
  const list = editor.state.doc.nodeAt(listPos);
  const link = editor.state.schema.nodes.wikiLink;
  if (list && link) {
    const tr = editor.state.tr;
    const byIndex = new Map(written.map((m) => [m.idea.index, m]));
    // Last item first: a replacement changes every position after it.
    const items: Array<{ index: number; pos: number }> = [];
    list.forEach((_item, offset, index) => {
      items.push({ index, pos: listPos + 1 + offset });
    });
    for (const { index, pos } of items.reverse()) {
      const m = byIndex.get(index);
      const paragraph = editor.state.doc.nodeAt(pos + 1);
      if (!m || !paragraph || paragraph.type.name !== "paragraph") continue;
      const from = pos + 2;
      tr.replaceWith(
        from,
        from + paragraph.content.size,
        link.create({ target: m.name, raw: `[[${m.name}]]` }),
      );
    }
    editor.view.dispatch(tr);
  }

  await folio.refreshTree();
  void useProjectStore.getState().refresh();
  return written.length;
}
