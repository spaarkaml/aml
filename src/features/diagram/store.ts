import { create } from "zustand";
import { describeFolioError } from "@/features/folio/errors";
import { commands } from "@/ipc";
import { diagramToSvg } from "./export";
import { fileNameFor, fromSvg } from "./format";
import { emptyHistory, type History, record, redo, settle, undo } from "./history";
import {
  addGroup,
  addNode,
  connect,
  type Diagram,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  type EdgeKind,
  emptyDiagram,
  extent,
  framed,
  type GroupShape,
  type NodeKind,
} from "./model";
import { duplicate, movable, prune, removeAll, type Selection, translate } from "./selection";

/** What the editor is pointed at: a note, and the file if this diagram already has one. */
interface Target {
  notePath: string;
  /** Note-relative path of the `.svg`, or null when this diagram is not saved yet. */
  assetPath: string | null;
}

/** A page, as the stage is asked to show one whole. */
interface Page {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DiagramState {
  open: boolean;
  doc: Diagram;
  /** The document as it was opened or last saved. "Unsaved" means "not this". */
  clean: Diagram;
  target: Target | null;
  selection: Selection;
  /** The shape whose label is being typed on the canvas itself, if one is. */
  editing: string | null;
  /** The node an edge is being drawn from, while you are dragging one out. */
  linking: string | null;
  tool: NodeKind | "select";
  /** The kind a double-click on the empty page adds: whichever shape tool was last picked up. */
  lastKind: NodeKind;
  saving: boolean;
  error: string | null;
  dirty: boolean;
  /** True while the editor is asking whether unsaved work may be thrown away. */
  confirming: boolean;
  history: History<Diagram>;
  /**
   * The page the stage was last asked to show whole. A new object each time it is asked, so
   * the stage re-centres when a drawing is opened or fitted and never because of an edit.
   */
  home: Page;

  create: (notePath: string) => void;
  edit: (notePath: string, assetPath: string) => Promise<void>;
  /** Leaves if there is nothing to lose, and asks first if there is. */
  requestClose: () => void;
  keepEditing: () => void;
  /** Leaves without asking: after a save, or once Discard has been chosen. */
  close: () => void;
  setTool: (tool: NodeKind | "select") => void;
  select: (selection: Selection) => void;
  setLinking: (id: string | null) => void;
  setEditing: (id: string | null) => void;

  /**
   * Replaces the document. Changes that name the same `gesture` — the moves of one drag, the
   * keystrokes of one label — are a single undo step until `commit` ends it (`history.ts`).
   */
  apply: (next: Diagram, gesture?: string) => void;
  commit: () => void;
  undo: () => void;
  redo: () => void;

  place: (kind: NodeKind, x: number, y: number) => void;
  placeGroup: (shape: GroupShape, x: number, y: number) => void;
  link: (from: string, to: string, kind?: EdgeKind) => void;
  patchNode: (id: string, patch: Partial<DiagramNode>, gesture?: string) => void;
  patchEdge: (id: string, patch: Partial<DiagramEdge>, gesture?: string) => void;
  patchGroup: (id: string, patch: Partial<DiagramGroup>, gesture?: string) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  nudge: (dx: number, dy: number) => void;
  /** Named for what it does, and never `fit`: Biome reads `fit(` as a focused test. */
  fitToDrawing: () => void;
  save: () => Promise<{ markdownPath: string; fresh: boolean } | null>;
}

function pageOf(d: Diagram): Page {
  return { x: d.x, y: d.y, width: d.width, height: d.height };
}

/** Everything a drawing starts from, whether it is new or about to be read from a file. */
function fresh(doc: Diagram) {
  return {
    doc,
    clean: doc,
    selection: [] as Selection,
    editing: null,
    linking: null,
    tool: "select" as const,
    error: null,
    dirty: false,
    confirming: false,
    history: emptyHistory<Diagram>(),
    home: pageOf(framed(doc)),
  };
}

/** UTF-8 → base64, in chunks: spreading a 40 kB drawing into `String.fromCharCode` overflows. */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export const useDiagramStore = create<DiagramState>()((set, get) => ({
  open: false,
  target: null,
  lastKind: "card",
  saving: false,
  ...fresh(emptyDiagram()),

  create: (notePath) =>
    set({ open: true, target: { notePath, assetPath: null }, ...fresh(emptyDiagram()) }),

  edit: async (notePath, assetPath) => {
    // Started from an empty page rather than whatever was drawn last, so a file that cannot
    // be read leaves nothing on screen that looks like it — and nothing that looks unsaved.
    set({ open: true, target: { notePath, assetPath }, saving: true, ...fresh(emptyDiagram()) });
    const r = await commands.assetReadText(notePath, assetPath);
    // Either way the file is let go of, not just reported: with it still in hand, Save would
    // write the empty page on screen over a drawing that was never read.
    if (r.status === "error") {
      set({ saving: false, target: null, error: describeFolioError(r.error) });
      return;
    }
    const doc = fromSvg(r.data);
    if (!doc) {
      // Someone else's SVG, or one AML wrote before it carried its model. Editing it would
      // mean throwing their file away and replacing it with a guess.
      set({
        saving: false,
        target: null,
        error: "This image is not an AML diagram, so it cannot be edited.",
      });
      return;
    }
    set({ saving: false, ...fresh(doc) });
  },

  requestClose: () => {
    if (get().dirty) set({ confirming: true, linking: null });
    else get().close();
  },
  keepEditing: () => set({ confirming: false }),
  close: () =>
    set({
      open: false,
      linking: null,
      selection: [],
      editing: null,
      error: null,
      confirming: false,
    }),

  setTool: (tool) =>
    set(tool === "select" ? { tool, linking: null } : { tool, lastKind: tool, linking: null }),

  // Turning to something else ends whatever run of typing or nudging was under way, so the
  // next change to the new selection is a step of its own.
  select: (selection) => {
    const { history, doc } = get();
    set({ selection, history: settle(history, doc) });
  },
  setLinking: (linking) => set({ linking }),
  setEditing: (editing) => {
    const { history, doc } = get();
    set({ editing, history: settle(history, doc) });
  },

  apply: (next, gesture) => {
    const { doc, clean, history } = get();
    if (next === doc) return;
    set({
      doc: next,
      dirty: next !== clean,
      confirming: false,
      history: record(history, doc, gesture ?? null),
    });
  },

  // Called when a drag ends or a field is left: the gesture is over, and whatever comes next
  // is a new step.
  commit: () => {
    const { doc, history } = get();
    set({ history: settle(history, doc) });
  },

  undo: () => {
    const { doc, clean, history, selection, editing } = get();
    const step = undo(history, doc);
    if (!step) return;
    set({
      doc: step.doc,
      history: step.history,
      // Measured against what was saved, not assumed: undoing every change made since then
      // leaves nothing unsaved, and nothing to ask about on the way out.
      dirty: step.doc !== clean,
      selection: prune(step.doc, selection),
      editing: editing && step.doc.nodes.some((n) => n.id === editing) ? editing : null,
      confirming: false,
    });
  },

  redo: () => {
    const { doc, clean, history, selection } = get();
    const step = redo(history, doc);
    if (!step) return;
    set({
      doc: step.doc,
      history: step.history,
      dirty: step.doc !== clean,
      selection: prune(step.doc, selection),
      confirming: false,
    });
  },

  // The tool stays in the hand after placing, so a row of cards is a row of clicks; Escape or
  // Select puts it down. The new shape's label is open at once: the next thing typed names it.
  place: (kind, x, y) => {
    const [next, id] = addNode(get().doc, kind, x, y);
    get().apply(next);
    set({ selection: [{ kind: "node", id }], editing: id, lastKind: kind });
  },

  placeGroup: (shape, x, y) => {
    const [next, id] = addGroup(get().doc, shape, x, y);
    get().apply(next);
    set({ selection: [{ kind: "group", id }], editing: null, tool: "select" });
  },

  link: (from, to, kind) => {
    const before = get().doc;
    const next = connect(before, from, to, kind);
    if (next === before) return;
    get().apply(next);
    const added = next.edges[next.edges.length - 1];
    set({ linking: null, selection: added ? [{ kind: "edge", id: added.id }] : [] });
  },

  patchNode: (id, patch, gesture) => {
    const doc = get().doc;
    get().apply(
      { ...doc, nodes: doc.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) },
      gesture,
    );
  },

  patchEdge: (id, patch, gesture) => {
    const doc = get().doc;
    get().apply(
      { ...doc, edges: doc.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)) },
      gesture,
    );
  },

  patchGroup: (id, patch, gesture) => {
    const doc = get().doc;
    get().apply(
      { ...doc, groups: doc.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) },
      gesture,
    );
  },

  removeSelected: () => {
    const { doc, selection } = get();
    if (selection.length === 0) return;
    get().apply(removeAll(doc, selection));
    set({ selection: [], editing: null });
  },

  duplicateSelected: () => {
    const { doc, selection } = get();
    const [next, copies] = duplicate(doc, selection);
    if (next === doc) return;
    get().apply(next);
    set({ selection: copies, editing: null });
  },

  // A run of arrow presses on the same selection is one step: nobody wants to undo a nudge a
  // pixel at a time. `select` ends the run.
  nudge: (dx, dy) => {
    const { doc, selection } = get();
    get().apply(translate(doc, movable(doc, selection), dx, dy), "nudge");
  },

  fitToDrawing: () => {
    const doc = get().doc;
    const page = extent(doc);
    const same =
      page.x === doc.x &&
      page.y === doc.y &&
      page.width === doc.width &&
      page.height === doc.height;
    // Already fitted: nothing to save and nothing to undo, but the view still comes home.
    if (!same) get().apply({ ...doc, ...page });
    set({ home: page });
  },

  save: async () => {
    const { doc, target } = get();
    if (!target) return null;
    set({ saving: true, error: null });
    const svg = diagramToSvg(doc);
    if (target.assetPath) {
      const r = await commands.assetWriteText(target.notePath, target.assetPath, svg);
      if (r.status === "error") {
        set({ saving: false, error: describeFolioError(r.error) });
        return null;
      }
      set({ saving: false, clean: doc, dirty: false });
      return { markdownPath: target.assetPath, fresh: false };
    }
    // A new diagram is written through the same assets path an image takes, so it lands
    // beside the note's other attachments and is referenced the same way.
    const base64 = toBase64(svg);
    const r = await commands.assetWrite(target.notePath, fileNameFor(doc), base64);
    if (r.status === "error") {
      set({ saving: false, error: describeFolioError(r.error) });
      return null;
    }
    set({
      saving: false,
      clean: doc,
      dirty: false,
      target: { notePath: target.notePath, assetPath: r.data.markdownPath },
    });
    return { markdownPath: r.data.markdownPath, fresh: true };
  },
}));
