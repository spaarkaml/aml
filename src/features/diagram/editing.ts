/**
 * What editing a drawing is, whoever owns the drawing (WP-7.1, WP-7.7).
 *
 * The note's diagram editor and the Whiteboard are the same engine with different owners: one
 * is a modal with a Save button, the other a file that saves itself. Everything between
 * opening and saving — the selection, a label being typed, undo by the gesture, placing,
 * linking, nudging — is here once, and each store adds only what is its own. The stage
 * (`DiagramStage`) is written against this and nothing else, so it draws either.
 *
 * Not a store: a slice a store spreads into itself, in the usual zustand way.
 */

import { type History, record, redo, settle, undo } from "./history";
import {
  addGroup,
  type BoardKind,
  connect,
  type Diagram,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  type EdgeKind,
  type GroupShape,
} from "./model";
import { duplicate, movable, prune, removeAll, type Selection, translate } from "./selection";

/** A camera: how far in, and where the drawing's origin sits on the stage. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

/** A page, as the stage is asked to show one whole. */
export interface Page {
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * Where the stage should look instead of fitting the page, when whoever asks already
   * knows: the camera a Whiteboard was left with on this device.
   */
  view?: View;
}

export interface Editing<K extends BoardKind = BoardKind> {
  doc: Diagram;
  /** The document as it was opened or last saved. "Unsaved" means "not this". */
  clean: Diagram;
  dirty: boolean;
  selection: Selection;
  /** The shape whose label is being typed on the canvas itself, if one is. */
  editing: string | null;
  /** The node an edge is being drawn from, while you are dragging one out. */
  linking: string | null;
  tool: K | "select";
  /** The kind a double-click on the empty page adds: whichever tool was last picked up. */
  lastKind: K;
  /** True while the owner is asking whether unsaved work may be thrown away. */
  confirming: boolean;
  history: History<Diagram>;
  /**
   * The page the stage was last asked to show whole. A new object each time it is asked, so
   * the stage re-centres when a drawing is opened or fitted and never because of an edit.
   */
  home: Page;

  keepEditing: () => void;
  setTool: (tool: K | "select") => void;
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

  place: (kind: K, x: number, y: number) => void;
  placeGroup: (shape: GroupShape, x: number, y: number) => void;
  link: (from: string, to: string, kind?: EdgeKind) => void;
  patchNode: (id: string, patch: Partial<DiagramNode>, gesture?: string) => void;
  patchEdge: (id: string, patch: Partial<DiagramEdge>, gesture?: string) => void;
  patchGroup: (id: string, patch: Partial<DiagramGroup>, gesture?: string) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  nudge: (dx: number, dy: number) => void;
}

/** What the stage may also be given, by an owner that has such things. All optional. */
export interface StageExtras {
  /**
   * Finishes the label being typed and starts the next card: under this one, or to its right
   * and linked from it. With this, Return and Tab in a label mean that.
   */
  chain?: (id: string, how: "below" | "linked") => void;
  /** A link was dragged out of `from` and let go over nothing, at `at`. */
  linkToNowhere?: (from: string, at: { x: number; y: number }) => void;
  /** A card that stands for something else was double-clicked: open what it stands for. */
  openNode?: (id: string) => void;
}

interface Options<K extends BoardKind> {
  /** Sets a new node of `kind` down at a point, returning the drawing and the node's id. */
  add: (d: Diagram, kind: K, x: number, y: number) => [Diagram, string];
  /**
   * Run over every document before it becomes the document: an owner whose cards size
   * themselves to their text does that here. Must return what it was given when it has
   * nothing to change, because "unsaved" is asked by identity.
   */
  tidy?: (d: Diagram) => Diagram;
}

type Acts<K extends BoardKind> = Pick<
  Editing<K>,
  | "keepEditing"
  | "setTool"
  | "select"
  | "setLinking"
  | "setEditing"
  | "apply"
  | "commit"
  | "undo"
  | "redo"
  | "place"
  | "placeGroup"
  | "link"
  | "patchNode"
  | "patchEdge"
  | "patchGroup"
  | "removeSelected"
  | "duplicateSelected"
  | "nudge"
>;

export function editingActs<K extends BoardKind>(
  set: (partial: Partial<Editing<K>>) => void,
  get: () => Editing<K>,
  options: Options<K>,
): Acts<K> {
  const tidy = options.tidy ?? ((d: Diagram) => d);
  return {
    keepEditing: () => set({ confirming: false }),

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

    apply: (raw, gesture) => {
      const { doc, clean, history } = get();
      const next = tidy(raw);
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
      const back = tidy(step.doc);
      set({
        doc: back,
        history: step.history,
        // Measured against what was saved, not assumed: undoing every change made since then
        // leaves nothing unsaved, and nothing to ask about on the way out.
        dirty: back !== clean,
        selection: prune(back, selection),
        editing: editing && back.nodes.some((n) => n.id === editing) ? editing : null,
        confirming: false,
      });
    },

    redo: () => {
      const { doc, clean, history, selection } = get();
      const step = redo(history, doc);
      if (!step) return;
      const forward = tidy(step.doc);
      set({
        doc: forward,
        history: step.history,
        dirty: forward !== clean,
        selection: prune(forward, selection),
        confirming: false,
      });
    },

    // The tool stays in the hand after placing, so a row of cards is a row of clicks; Escape or
    // Select puts it down. The new shape's label is open at once: the next thing typed names it.
    place: (kind, x, y) => {
      const [next, id] = options.add(get().doc, kind, x, y);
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
  };
}
