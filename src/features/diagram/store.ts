import { create } from "zustand";
import { describeFolioError } from "@/features/folio/errors";
import { commands } from "@/ipc";
import { type Editing, editingActs, type Page } from "./editing";
import { diagramToSvg } from "./export";
import { fileNameFor, fromSvg } from "./format";
import { emptyHistory, type History } from "./history";
import { addNode, type Diagram, emptyDiagram, extent, framed, type NodeKind } from "./model";
import type { Selection } from "./selection";

/** What the editor is pointed at: a note, and the file if this diagram already has one. */
interface Target {
  notePath: string;
  /** Note-relative path of the `.svg`, or null when this diagram is not saved yet. */
  assetPath: string | null;
}

/**
 * The note's diagram editor: the editing every drawing has (`editing.ts`), and what is this
 * owner's alone — a note to belong to, a Save button, and a question on the way out.
 */
interface DiagramState extends Editing<NodeKind> {
  open: boolean;
  target: Target | null;
  saving: boolean;
  error: string | null;

  create: (notePath: string) => void;
  edit: (notePath: string, assetPath: string) => Promise<void>;
  /** Leaves if there is nothing to lose, and asks first if there is. */
  requestClose: () => void;
  /** Leaves without asking: after a save, or once Discard has been chosen. */
  close: () => void;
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
    history: emptyHistory<Diagram>() as History<Diagram>,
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
  ...editingActs<NodeKind>(set, get, { add: addNode }),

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
    if (doc.board) {
      // A Whiteboard is a file of its own that saves itself against the copy it last read
      // (WP-7.7). Saved from here it would be written as a diagram, behind that guard's back.
      set({
        saving: false,
        target: null,
        error: "This is a Whiteboard. Open it from its Project to change it.",
      });
      return;
    }
    set({ saving: false, ...fresh(doc) });
  },

  requestClose: () => {
    if (get().dirty) set({ confirming: true, linking: null });
    else get().close();
  },
  close: () =>
    set({
      open: false,
      linking: null,
      selection: [],
      editing: null,
      error: null,
      confirming: false,
    }),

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
