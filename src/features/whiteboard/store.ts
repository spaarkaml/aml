/**
 * The open Whiteboard (WP-7.7).
 *
 * A Whiteboard is the diagram's engine with a different owner: a file of its own in the
 * Project, with no page and no Save button. So this store is the editing every drawing has
 * (`diagram/editing.ts`) plus what is a Whiteboard's alone — the file and the copy of it last
 * read, saving by itself, ideas, and cards that stand for Notes.
 *
 * Nothing here knows about the DOM. The first five acts below (`addIdea`, `placeNote`,
 * `makeNote`, `select`, and the `selection` they leave) are what anything else in AML uses
 * to put things on a Whiteboard — the screen today, the Desk's capture field and a drag
 * from the Browser later — and they are tested without a stage.
 */

import { create } from "zustand";
import { type Editing, editingActs, type View } from "@/features/diagram/editing";
import { whiteboardToSvg } from "@/features/diagram/export";
import { fromSvg } from "@/features/diagram/format";
import { emptyHistory, type History } from "@/features/diagram/history";
import {
  addIdea,
  addNode,
  type BoardKind,
  type Box,
  connect,
  contentBox,
  type Diagram,
  type DiagramGroup,
  type DiagramNode,
  emptyBoard,
  extent,
  type MarkTone,
  NOTE_CARD,
  nextId,
  removeNode,
} from "@/features/diagram/model";
import { prune, type Selected, type Selection } from "@/features/diagram/selection";
import { fitAll } from "@/features/diagram/shapes";
import { describeFolioError } from "@/features/folio/errors";
import { useFolioStore } from "@/features/folio/store";
import { commands, type WhiteboardFile, type WhiteboardInfo } from "@/ipc";
import { isWithin, noteTitle, parentDir } from "@/lib/paths";
import { cameraKey, useCamerasStore } from "./cameras";
import { bake, type Facts } from "./facts";
import { type Direction, nearest, nearestTo } from "./navigate";
import { type Destination, makeNote as makeTheNote, openNote, takeThePage } from "./notes";
import { below, beside, centred, clear } from "./spots";

/** How long after the last change a Whiteboard is written. Long enough not to chase a drag. */
export const AUTOSAVE_MS = 800;

interface Point {
  x: number;
  y: number;
}

export interface WhiteboardState extends Editing<BoardKind> {
  /** The Project a new Whiteboard is being named in, while it has no name yet. */
  naming: string | null;
  /** Folio-relative folder of the Project the open Whiteboard belongs to. */
  project: string | null;
  /** Folio-relative path of the open Whiteboard's file, whether or not it exists yet. */
  path: string | null;
  name: string;
  /** The file's mtime as last read or written, or null while there is no file. */
  mtime: number | null;
  /** The Whiteboards of `listOf`, as last read. */
  list: WhiteboardInfo[];
  listOf: string | null;
  /** What the Project's Notes say, for the cards that stand for them; null while unknown. */
  facts: Facts | null;
  saving: boolean;
  error: string | null;
  /**
   * The file changed on disk while there was unsaved work here. Nothing is written until
   * the user has chosen between the two, and they are asked once.
   */
  stale: boolean;

  // ---- what the rest of AML calls ----

  /**
   * Adds an idea saying `text` and selects it. `at` is where its top-left corner goes, in the
   * Whiteboard's own coordinates; without it the idea goes beside `linkedFrom`, or failing
   * that near the middle of what is on screen. With `linkedFrom` — a card's id — a link is
   * drawn to it from that card. Returns the idea's id, or null with no Whiteboard open.
   */
  addIdea: (text: string, at?: Point, linkedFrom?: string) => string | null;
  /**
   * Puts the Note at the Folio-relative `path` on the Whiteboard as a card and selects it.
   * A Note already there is selected rather than added twice. Returns the card's id, or null
   * when the Note is not in this Whiteboard's Project.
   */
  placeNote: (path: string, at?: Point) => string | null;
  /**
   * Turns an idea into a Note: its first line is the title and the rest the synopsis. The
   * card stays where it is, with its links, and stands for the Note from then on. Returns
   * the Note's path, or null when it could not be made (and the idea is still an idea).
   */
  makeNote: (ideaId: string, destination: Destination) => Promise<string | null>;
  /** Selects these: a selection as the stage has it, or just the ids of cards. */
  select: (selection: Selection | string[]) => void;

  // ---- the file ----

  refresh: (project: string) => Promise<void>;
  /** Starts a new Whiteboard in `project`: the screen asks what to call it. */
  begin: (project: string) => Promise<void>;
  /** Opens an empty Whiteboard called `name`. No file is made until something is on it. */
  create: (project: string, name: string) => Promise<string | null>;
  open: (path: string) => Promise<boolean>;
  /** Saves and leaves. False when it could not be saved and is still open. */
  close: () => Promise<boolean>;
  /** Writes now, if there is anything to write. */
  save: () => Promise<boolean>;
  rename: (name: string) => Promise<boolean>;
  /**
   * Lets go of the open Whiteboard without writing: the Folio it belonged to is gone, and a
   * write now would land in whichever Folio is open next.
   */
  forget: () => void;
  /**
   * Leaves for good: the Folio or the app is closing, so nobody can be asked anything. Saves
   * as `close` does; work that cannot go over a file that changed underneath it is written
   * beside that file as a new Whiteboard, so neither is lost.
   */
  leave: () => Promise<void>;
  /** Moves the file to the OS Trash and leaves. */
  trash: () => Promise<void>;
  /** The watcher saw the Folio change: look at the file again. */
  changedOnDisk: (paths?: string[]) => Promise<void>;
  /** Takes the file as it now is on disk, giving up what was unsaved here. */
  reload: () => Promise<void>;
  /** Writes what is here over what is on disk. */
  keepMine: () => Promise<void>;
  /** The open Whiteboard's own file or Project folder was moved. */
  moved: (project: string, path: string) => void;
  setFacts: (facts: Facts | null) => void;

  // ---- the stage's ----

  /** Makes an empty idea and opens it for typing; one undo takes it and its text away. */
  startIdea: (at?: Point, linkedFrom?: string, text?: string, tone?: MarkTone | "neutral") => void;
  chain: (id: string, how: "below" | "linked") => void;
  linkToNowhere: (from: string, at: Point) => void;
  openNode: (id: string) => void;
  /** A frame round the selected cards, or an empty one in the middle of the view. */
  addFrame: () => void;
  /** Moves the selection to the nearest card that way. */
  step: (direction: Direction) => void;
  /** Shows everything. Never `fit`: Biome reads `fit(` as a focused test. */
  fitToView: () => void;
}

/** The middle of what the stage is showing, in the Whiteboard's coordinates. */
let looking: Point = { x: 0, y: 0 };

/** Told by the stage as the view moves: where a card with no place of its own should go. */
export function lookAt(point: Point): void {
  looking = point;
}

/** The middle of the view, for whoever sets something down with no place in mind. */
export function lookingAt(): Point {
  return looking;
}

/** Everything a Whiteboard starts from, whether it is new or just read from its file. */
function fresh(doc: Diagram, view?: View) {
  return {
    doc,
    clean: doc,
    dirty: false,
    selection: [] as Selection,
    editing: null,
    linking: null,
    tool: "select" as const,
    lastKind: "idea" as const,
    confirming: false,
    history: emptyHistory<Diagram>() as History<Diagram>,
    home: view ? { ...extent(doc), view } : { ...extent(doc) },
    saving: false,
    error: null,
    stale: false,
  };
}

function isBlankIdea(node: DiagramNode | undefined): boolean {
  return node !== undefined && node.kind === "idea" && node.ref === undefined && !node.text.trim();
}

/** One thing at a time on the file: a write, then the look at what the watcher reported. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** The Whiteboard a save was refused for, so that leaving it a second time is allowed. */
let refused: string | null = null;

function cancelSave(): void {
  clearTimeout(timer);
  timer = undefined;
}

export const useWhiteboardStore = create<WhiteboardState>()((set, get) => {
  const tidy = (d: Diagram) => fitAll(bake(d, get().facts));
  // The slice knows the editing and nothing else, and this store's `select` takes more than
  // the slice's does — so what it sets is handed on as the part of this state that it is.
  const setEditingState = (partial: Partial<Editing<BoardKind>>) =>
    set(partial as Partial<WhiteboardState>);
  const base = editingActs<BoardKind>(setEditingState, get, {
    add: (d, kind, x, y) =>
      kind === "idea" ? addIdea(d, "", centred({ x, y })) : addNode(d, kind, x, y),
    tidy,
  });

  /** The file as read, as the open Whiteboard. `settled` keeps the view where it is. */
  const adopt = (project: string, file: WhiteboardFile, parsed: Diagram, settled: boolean) => {
    const loaded: Diagram = parsed.board ? parsed : { ...parsed, board: true };
    const camera =
      useCamerasStore.getState().views[cameraKey(useFolioStore.getState().folio?.root, file.path)];
    const start = fresh(loaded, camera);
    const doc = tidy(loaded);
    set({
      ...start,
      naming: null,
      project,
      path: file.path,
      name: file.name,
      mtime: file.mtime,
      doc,
      // A card whose Note has changed since the file was written is already out of date.
      dirty: doc !== loaded,
      ...(settled ? { home: get().home } : {}),
    });
  };

  const closed = () => ({
    naming: null,
    project: null,
    path: null,
    name: "",
    mtime: null,
    ...fresh(emptyBoard()),
  });

  /** Writes the Whiteboard if it differs from what was last read or written. */
  const write = (): Promise<boolean> =>
    serial(async () => {
      const { path, doc, clean, mtime, stale } = get();
      if (!path || stale) return false;
      if (doc === clean) return true;
      set({ saving: true });
      const r = await commands.whiteboardWrite(path, whiteboardToSvg(doc), mtime);
      // Left, or turned to another, while the write was out: nothing here is about it now.
      if (get().path !== path) return r.status === "ok";
      if (r.status === "error") {
        // Not the file we hold: somebody else's write got there first. Nothing was written.
        if (r.error.kind === "conflict") set({ saving: false, stale: true });
        else set({ saving: false, error: describeFolioError(r.error) });
        return false;
      }
      refused = null;
      set({
        saving: false,
        mtime: r.data.mtime,
        clean: doc,
        // Whatever was done while the write was out is still to be written.
        dirty: get().doc !== doc,
        error: null,
      });
      if (mtime === null) {
        const { project } = get();
        if (project) void get().refresh(project);
      }
      return true;
    });

  /** Runs the document through `tidy` again: the facts changed, not the drawing. */
  const retidy = () => {
    const { doc, clean, path } = get();
    if (!path) return;
    const next = tidy(doc);
    if (next !== doc) set({ doc: next, dirty: next !== clean });
  };

  /** A label is done with. An idea left with nothing in it was never an idea. */
  const leave = (id: string) => {
    const { doc, history, clean, selection } = get();
    if (!isBlankIdea(doc.nodes.find((n) => n.id === id))) return;
    const gesture = `text:node:${id}`;
    const before = history.past[history.past.length - 1];
    if (history.gesture === gesture && before && !before.nodes.some((n) => n.id === id)) {
      // Made and abandoned in one go: the drawing is what it was, with nothing to undo.
      set({
        doc: before,
        dirty: before !== clean,
        history: { past: history.past.slice(0, -1), future: history.future, gesture: null },
        selection: prune(before, selection),
      });
      return;
    }
    // An idea that had words and was emptied: taking it away is a step, and undo brings it
    // back with what it said.
    base.apply(removeNode(doc, id), gesture);
    set({ selection: prune(get().doc, get().selection) });
  };

  const toSelection = (ids: string[]): Selection => {
    const { doc } = get();
    const out: Selection = [];
    for (const id of ids) {
      const kind: Selected["kind"] | null = doc.nodes.some((n) => n.id === id)
        ? "node"
        : doc.groups.some((g) => g.id === id)
          ? "group"
          : doc.edges.some((e) => e.id === id)
            ? "edge"
            : null;
      if (kind) out.push({ kind, id });
    }
    return out;
  };

  return {
    naming: null,
    project: null,
    path: null,
    name: "",
    mtime: null,
    list: [],
    listOf: null,
    facts: null,
    ...fresh(emptyBoard()),
    ...base,

    // ------------------------------------------------------------ what the rest of AML calls

    addIdea: (text, at, linkedFrom) => {
      const { doc, path } = get();
      if (!path) return null;
      const from = linkedFrom ? doc.nodes.find((n) => n.id === linkedFrom) : undefined;
      const spot = at ?? (from ? beside(doc, from) : clear(doc, centred(looking)));
      let [next, id] = addIdea(doc, text, spot);
      if (from) next = connect(next, from.id, id);
      if (get().editing) get().setEditing(null);
      base.apply(next);
      base.select([{ kind: "node", id }]);
      return id;
    },

    placeNote: (notePath, at) => {
      const { doc, path, project, facts } = get();
      if (!path || !project || notePath === project || !isWithin(notePath, project)) return null;
      const ref = notePath.slice(project.length + 1);
      const there = doc.nodes.find((n) => n.ref === ref);
      if (there) {
        base.select([{ kind: "node", id: there.id }]);
        return there.id;
      }
      const fact = facts?.get(ref);
      const id = nextId(
        "n",
        doc.nodes.map((n) => n.id),
      );
      const spot = at ?? clear(doc, centred(looking, NOTE_CARD), NOTE_CARD);
      const card: DiagramNode = {
        id,
        kind: "card",
        x: Math.round(spot.x),
        y: Math.round(spot.y),
        w: NOTE_CARD.w,
        h: NOTE_CARD.h,
        tone: "neutral",
        // What the Note says is laid over this at once when it is known (`bake`).
        text: fact?.title ?? noteTitle(notePath),
        ref,
      };
      if (get().editing) get().setEditing(null);
      base.apply({ ...doc, nodes: [...doc.nodes, card] });
      base.select([{ kind: "node", id }]);
      return id;
    },

    makeNote: async (ideaId, destination) => {
      const { doc, project } = get();
      const idea = doc.nodes.find((n) => n.id === ideaId);
      if (!project || !idea || idea.kind !== "idea" || idea.ref !== undefined) return null;
      const [first = "", ...rest] = idea.text.split("\n");
      const title = first.trim();
      const synopsis = rest.join(" ").replace(/\s+/g, " ").trim();
      if (!title) return null;
      if (get().editing === ideaId) get().setEditing(null);
      const made = await makeTheNote(project, destination, title, synopsis);
      if (!made || !isWithin(made, project)) {
        set({ error: "That idea could not be made into a Note." });
        return null;
      }
      // The idea as it is now, not as it was when the Note was asked for: it may have moved.
      const now = get().doc;
      const still = now.nodes.find((n) => n.id === ideaId);
      if (get().project !== project || !still) return made;
      const card: DiagramNode = {
        id: still.id,
        kind: "card",
        x: still.x,
        y: still.y,
        w: NOTE_CARD.w,
        h: NOTE_CARD.h,
        tone: "neutral",
        text: noteTitle(made),
        ref: made.slice(project.length + 1),
      };
      if (synopsis) card.sub = synopsis;
      if (destination.kind === "bible") card.face = "bible";
      // One step: undo puts the idea back. The Note stays — undo never deletes a file.
      base.apply({ ...now, nodes: now.nodes.map((n) => (n.id === ideaId ? card : n)) });
      set({ error: null });
      return made;
    },

    select: (selection) => {
      const all: (Selected | string)[] = selection;
      const ids = all.filter((it): it is string => typeof it === "string");
      const items = all.filter((it): it is Selected => typeof it !== "string");
      base.select([...items, ...toSelection(ids)]);
    },

    // --------------------------------------------------------------------------- the file

    refresh: async (project) => {
      const r = await commands.whiteboardsList(project);
      set({ list: r.status === "ok" ? r.data : [], listOf: project });
    },

    begin: async (project) => {
      if (!(await get().close())) return;
      takeThePage();
      set({ ...closed(), naming: project });
    },

    create: async (project, name) => {
      if (!(await get().close())) return null;
      const r = await commands.whiteboardNew(project, name);
      if (r.status === "error") {
        set({ error: describeFolioError(r.error) });
        return null;
      }
      takeThePage();
      set({ ...closed(), project, path: r.data.path, name: r.data.name });
      return r.data.path;
    },

    open: async (path) => {
      if (get().path === path) return true;
      if (!(await get().close())) return false;
      const project = parentDir(parentDir(path));
      const r = await serial(() => commands.whiteboardRead(path));
      if (r.status === "error") {
        void get().refresh(project);
        return false;
      }
      const parsed = fromSvg(r.data.text);
      // Somebody else's SVG put in the folder by hand: opening it would be the first step
      // towards writing over it.
      if (!parsed) return false;
      takeThePage();
      adopt(project, r.data, parsed, false);
      return true;
    },

    close: async () => {
      cancelSave();
      const { path } = get();
      if (!path) {
        if (get().naming) set({ naming: null });
        return true;
      }
      // A label still open is finished first: what was typed is part of what is saved.
      if (get().editing) get().setEditing(null);
      let saved = await write();
      // Something done while that write was out is written too, before the drawing is let go.
      if (saved && get().path === path && get().doc !== get().clean) saved = await write();
      if (get().path !== path) return true;
      if (!saved) {
        // A choice is waiting to be made, and leaving is not one of the answers.
        if (get().stale) return false;
        // A disk that will not take the file: said once, and not a reason to be kept here.
        if (refused !== path) {
          refused = path;
          return false;
        }
      }
      refused = null;
      set(closed());
      return true;
    },

    save: () => {
      cancelSave();
      return write();
    },

    rename: async (raw) => {
      const { path, project, mtime, name } = get();
      const wanted = raw.trim();
      if (!path || !project || !wanted || wanted === name) return false;
      const root = useFolioStore.getState().folio?.root;
      if (mtime === null) {
        // Nothing on disk yet: it is only being called something else.
        const r = await commands.whiteboardNew(project, wanted);
        if (r.status === "error" || get().path !== path) return false;
        set({ path: r.data.path, name: r.data.name });
        return true;
      }
      cancelSave();
      if (!(await write())) return false;
      const r = await serial(() => commands.whiteboardRename(path, wanted));
      if (get().path !== path) return false;
      if (r.status === "error") {
        set({
          error:
            r.error.kind === "alreadyExists"
              ? "There is already a Whiteboard with that name."
              : describeFolioError(r.error),
        });
        return false;
      }
      useCamerasStore.getState().move(cameraKey(root, path), cameraKey(root, r.data.path));
      set({ path: r.data.path, name: r.data.name, mtime: r.data.mtime, error: null });
      void get().refresh(project);
      return true;
    },

    forget: () => {
      cancelSave();
      refused = null;
      set(closed());
    },

    leave: async () => {
      if (await get().close()) return;
      const { path, project, name, doc, clean, stale } = get();
      if (!path || !project || !stale || doc === clean) return;
      const r = await commands.whiteboardNew(project, name);
      if (r.status === "ok") {
        await serial(() => commands.whiteboardWrite(r.data.path, whiteboardToSvg(doc), null));
      }
      if (get().path === path) get().forget();
    },

    trash: async () => {
      cancelSave();
      const { path, project, mtime } = get();
      if (!path) return;
      if (mtime !== null) {
        const r = await serial(() => commands.whiteboardTrash(path));
        if (r.status === "error" && r.error.kind !== "notFound") {
          set({ error: describeFolioError(r.error) });
          return;
        }
      }
      useCamerasStore.getState().forget(cameraKey(useFolioStore.getState().folio?.root, path));
      if (get().path === path) set(closed());
      if (project) void get().refresh(project);
    },

    changedOnDisk: (paths) =>
      serial(async () => {
        const { path, project } = get();
        if (!path || !project) return;
        if (paths && paths.length > 0 && !paths.some((p) => p === path || isWithin(path, p))) {
          return;
        }
        const r = await commands.whiteboardRead(path);
        if (get().path !== path) return;
        if (r.status === "error") {
          // Gone: trashed or renamed on the other machine. With nothing unsaved there is
          // nothing to keep open; with something, it is the same question as any conflict.
          if (r.error.kind !== "notFound" || get().mtime === null) return;
          if (get().dirty) set({ stale: true });
          else set(closed());
          return;
        }
        // Our own write, reported back to us.
        if (r.data.mtime === get().mtime) return;
        if (get().dirty) {
          set({ stale: true });
          return;
        }
        const parsed = fromSvg(r.data.text);
        if (parsed) adopt(project, r.data, parsed, true);
      }),

    reload: () =>
      serial(async () => {
        const { path, project } = get();
        if (!path || !project) return;
        cancelSave();
        const r = await commands.whiteboardRead(path);
        if (get().path !== path) return;
        const parsed = r.status === "ok" ? fromSvg(r.data.text) : null;
        if (r.status === "ok" && parsed) adopt(project, r.data, parsed, true);
        else set(closed());
      }),

    keepMine: async () => {
      const { path } = get();
      if (!path) return;
      const r = await serial(() => commands.whiteboardRead(path));
      if (get().path !== path) return;
      // What is on disk now is what ours replaces — or nothing is, and ours is made again.
      set({ mtime: r.status === "ok" ? r.data.mtime : null, stale: false });
      await write();
    },

    moved: (project, path) => {
      const root = useFolioStore.getState().folio?.root;
      const from = get().path;
      if (from) useCamerasStore.getState().move(cameraKey(root, from), cameraKey(root, path));
      set({ project, path });
    },

    setFacts: (facts) => {
      set({ facts });
      retidy();
    },

    // -------------------------------------------------------------------------- the stage's

    // A shape from the Shapes menu is placed once and the hand is empty again: what a
    // double-click makes here is always an idea.
    setTool: (tool) => set({ tool, linking: null }),

    setEditing: (id) => {
      const was = get().editing;
      if (was && was !== id) leave(was);
      base.setEditing(id);
    },

    place: (kind, x, y) => {
      if (kind === "idea") {
        get().startIdea(centred({ x, y }));
        return;
      }
      if (get().editing) get().setEditing(null);
      base.place(kind, x, y);
      set({ tool: "select", lastKind: "idea" });
    },

    startIdea: (at, linkedFrom, text = "", tone) => {
      if (!get().path) return;
      if (get().editing) get().setEditing(null);
      const doc = get().doc;
      const from = linkedFrom ? doc.nodes.find((n) => n.id === linkedFrom) : undefined;
      const spot = at ?? (from ? beside(doc, from) : clear(doc, centred(looking)));
      let [next, id] = addIdea(doc, text, spot, tone);
      if (from) next = connect(next, from.id, id);
      // Making it and typing it are one gesture, so one undo takes the idea away whole.
      base.apply(next, `text:node:${id}`);
      set({ selection: [{ kind: "node", id }], editing: id, linking: null, tool: "select" });
    },

    chain: (id, how) => {
      const node = get().doc.nodes.find((n) => n.id === id);
      get().setEditing(null);
      // Return on an idea with nothing in it is how a run of them ends.
      if (node?.kind !== "idea" || !node.text.trim()) return;
      const doc = get().doc;
      const now = doc.nodes.find((n) => n.id === id);
      if (!now) return;
      const tone = now.tone as MarkTone | "neutral";
      if (how === "linked") get().startIdea(beside(doc, now), id, "", tone);
      else get().startIdea(below(doc, now), undefined, "", tone);
    },

    linkToNowhere: (from, at) => get().startIdea(centred(at), from),

    openNode: (id) => {
      const { doc, project, facts } = get();
      const ref = doc.nodes.find((n) => n.id === id)?.ref;
      // A Note that is gone cannot be gone to; the card says so and that is all.
      if (!project || ref === undefined || (facts && !facts.has(ref))) return;
      // Going to the Note is what leaves the Desk for the Page; the Whiteboard stays as it is.
      openNote(`${project}/${ref}`);
    },

    addFrame: () => {
      const { doc, selection, path } = get();
      if (!path) return;
      const picked = doc.nodes.filter((n) =>
        selection.some((it) => it.kind === "node" && it.id === n.id),
      );
      const round = picked.length > 0 ? contentBox({ ...doc, nodes: picked, groups: [] }) : null;
      // Room all round, and more at the top, where the frame's name is written.
      const box: Box = round
        ? { x: round.x - 24, y: round.y - 44, w: round.w + 48, h: round.h + 68 }
        : { x: Math.round(looking.x - 160), y: Math.round(looking.y - 110), w: 320, h: 220 };
      const id = nextId(
        "g",
        doc.groups.map((g) => g.id),
      );
      const frame: DiagramGroup = { id, shape: "rect", ...box, tone: "neutral", text: "Frame" };
      // Drawn behind, biggest first, so a frame inside a frame is still there to press.
      const groups = [...doc.groups, frame].sort((a, b) => b.w * b.h - a.w * a.h);
      if (get().editing) get().setEditing(null);
      base.apply({ ...doc, groups });
      set({ selection: [{ kind: "group", id }], tool: "select" });
    },

    step: (direction) => {
      const { doc, selection } = get();
      const cards = selection.filter((it) => it.kind === "node");
      const from = cards[cards.length - 1]?.id;
      const to = from ? nearest(doc.nodes, from, direction) : nearestTo(doc.nodes, looking);
      if (to) base.select([{ kind: "node", id: to }]);
    },

    fitToView: () => set({ home: { ...extent(get().doc) } }),
  };
});

// It saves itself: a short pause after the last change, and never while the only change is
// an idea that has been opened and not yet given a word.
useWhiteboardStore.subscribe((state, prev) => {
  if (state.doc === prev.doc && state.editing === prev.editing && state.stale === prev.stale) {
    return;
  }
  cancelSave();
  if (!state.path || !state.dirty || state.stale) return;
  timer = setTimeout(() => {
    timer = undefined;
    const now = useWhiteboardStore.getState();
    if (isBlankIdea(now.doc.nodes.find((n) => n.id === now.editing))) return;
    void now.save();
  }, AUTOSAVE_MS);
});
