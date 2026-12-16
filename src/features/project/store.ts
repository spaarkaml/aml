import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nowTime, todayIso } from "@/features/daily/dates";
import { onlyNote, renamed, threadRenamed } from "@/features/desk/selection";
import { useDeskStore } from "@/features/desk/store";
import { fileNameFor } from "@/features/editor/autoTitle";
import { useEditorStore } from "@/features/editor/store";
import { describeFolioError } from "@/features/folio/errors";
import { findNode, freeName, renameFollowers, useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { isLoaded, setProperties } from "@/features/properties/edit";
import { useTabsStore } from "@/features/tabs/store";
import { templateHomes, useTemplatesStore } from "@/features/templates/store";
import { useTypesStore } from "@/features/types/store";
import { useViewsStore } from "@/features/views/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import {
  type AppearanceRow,
  type BinderItem,
  commands,
  type Project,
  type ProjectInfo,
  type TemplateInfo,
} from "@/ipc";
import { joinPath, noteTitle, parentDir } from "@/lib/paths";
import { type DropPlan, dropPlan, nestPlan, orderWith, renamePlan, shiftOrder } from "./project";

/**
 * Where entering a Project leaves you. `desk` is the ordinary answer — a Project is entered
 * to be planned, and the Desk is where that is done (WP-5.12). `stay` only makes it the
 * Project in the Browser: for the Project remembered from the last launch, and for a note's
 * own Project being found on the way to its card.
 */
export type EnterWhere = "desk" | "stay";
/**
 * What the Corkboard tints its cards by. Type is the colour a Type already has everywhere
 * else; Label, which this was once offered as, is retired (WP-5.12) and no longer a choice.
 */
export type ColourBy = "type" | "status" | "none";

interface ProjectState {
  /** Every Project in the Folio, for the Overview and the Browser. */
  list: ProjectInfo[];
  /** The Folio these belong to, so the Project you were in is remembered per Folio. */
  root: string | null;
  byFolio: Record<string, string>;
  /** The Project being worked in — the Binder replaces the Browser while it is set. */
  current: string | null;
  project: Project | null;
  /** The story bible against the manuscript, as last read; null until it has been (WP-5.9). */
  appearances: AppearanceRow[] | null;
  colourBy: ColourBy;
  error: string | null;

  setRoot: (root: string | null) => void;
  refresh: () => Promise<void>;
  clear: () => void;
  /** Opens a Project: the Binder in the Browser and, unless told to stay, the Desk. */
  enter: (path: string, where?: EnterWhere) => Promise<void>;
  /** Leaves the Project. From the Desk that is back to the Page: the Desk is a Project's. */
  leave: () => void;
  setColourBy: (by: ColourBy) => void;
  /** Makes `path` a Project (creating the folder if needed) and opens it. */
  create: (path: string, title?: string) => Promise<boolean>;
  save: (patch: {
    title?: string;
    target?: number | null;
    deadline?: string | null;
  }) => Promise<void>;
  include: (rel: string, include: boolean) => Promise<void>;
  card: (
    note: string,
    patch: { synopsis?: string; label?: string; status?: string },
  ) => Promise<void>;
  /**
   * Sets one front-matter key of a document: the editor's way when it is the Note in the
   * editor, Rust's when it is not — the same rule `card` follows, for a key of any name. A
   * Type is chosen, not typed: pass the Type's id.
   */
  cell: (note: string, key: string, value: string) => Promise<void>;
  /**
   * Moves these documents one place earlier or later in the Binder, inside their part. The
   * Binder's order is the one order there is, so every lens follows at once.
   */
  shift: (notes: string[], offset: -1 | 1) => Promise<void>;
  /** Sets the order of the plot threads' lanes: every lane, top to bottom. */
  setThreads: (threads: string[]) => Promise<void>;
  /** Puts one document on exactly these threads, in its own front matter. */
  noteThreads: (note: string, threads: string[]) => Promise<void>;
  /** Renames a thread in every document on it; an empty name takes it off them all. */
  renameThread: (from: string, to: string) => Promise<void>;
  /** Gives the Project a story bible: a folder, four Types with Templates, a View of each. */
  addBible: () => Promise<void>;
  /** Reads where the bible's notes turn up in the manuscript. Nothing is stored. */
  loadAppearances: () => Promise<void>;
  /**
   * Makes a bible note of `type` called `name`, from that Type's Template, and gives it a row
   * on Appearances. It is not opened: the screen it was named on is still the place to be.
   */
  newBibleNote: (type: string, name: string) => Promise<string | null>;
  /**
   * Makes a document called `name` and writes it into the Binder where it was added: at the
   * end of the part `parent`, or — with `parent` empty, at the top of the Project — at the
   * end of the loose documents `anchor` stands among, or last of all. Never opens it.
   */
  addDocument: (name: string, parent: string, anchor?: string) => Promise<string | null>;
  /** Makes a part called `name` at the end of `parent`, or of the Project. */
  addPart: (name: string, parent: string) => Promise<string | null>;
  /** Renames a Binder item where it stands; links follow, and so does its place. */
  renameItem: (item: Pick<BinderItem, "path" | "name" | "kind">, name: string) => Promise<boolean>;
  /** Drops `from` above or below `to`; moves the file too when it changes part. */
  drop: (from: string, to: string, before: boolean) => Promise<void>;
  /** Drops `from` into the part `folder`, at the end of it. */
  nest: (from: string, folder: string) => Promise<void>;
  /** Puts `rel` straight after `afterRel` in the Binder (the split command's placement). */
  insertAfter: (afterRel: string, rel: string) => Promise<void>;
}

/**
 * Projects (ADR-004, WP-5.1). Which Project you are in is per device and per Folio — it is
 * where you are working, not a fact about the work — so it lives here and in `localStorage`,
 * never in the Folio.
 */
export const useProjectStore = create<ProjectState>()(
  persist(
    (set, get) => ({
      list: [],
      root: null,
      byFolio: {},
      current: null,
      project: null,
      appearances: null,
      colourBy: "status",
      error: null,

      setRoot: (root) => {
        const current = root ? (get().byFolio[root] ?? null) : null;
        set({ root, current, project: null, appearances: null });
        if (root) {
          void get().refresh();
          if (current) void get().enter(current, "stay");
        }
      },

      refresh: async () => {
        const r = await commands.projectsList();
        if (r.status === "ok") set({ list: r.data });
        // A Project open in the Binder is re-read too, so a note that arrived over sync
        // appears in it without anyone asking.
        const { current } = get();
        if (!current) return;
        const p = await commands.projectRead(current);
        if (p.status === "ok") set({ project: p.data });
        else set({ current: null, project: null });
      },

      clear: () =>
        set({ list: [], current: null, project: null, appearances: null, error: null, root: null }),

      enter: async (path, where = "desk") => {
        const r = await commands.projectRead(path);
        if (r.status === "error") {
          set({ error: "That Project could not be opened." });
          return;
        }
        const { root, current } = get();
        // What was selected was the other Project's.
        if (current !== path) useDeskStore.getState().clear();
        set((s) => ({
          current: path,
          project: r.data,
          appearances: current === path ? s.appearances : null,
          error: null,
          byFolio: root ? { ...s.byFolio, [root]: path } : s.byFolio,
        }));
        const layout = useLayoutStore.getState();
        if (where === "desk") {
          // The Desk is the Layout's centre, so a View in front of it would hide the arrival.
          void useWhiteboardStore.getState().close();
          useViewsStore.getState().close();
          layout.setLayout("desk");
        }
        useLayoutStore.getState().setLeftView("folio");
      },

      leave: () => {
        const { root } = get();
        useLayoutStore.getState().setLayout("page");
        useDeskStore.getState().clear();
        set((s) => {
          const byFolio = { ...s.byFolio };
          if (root) delete byFolio[root];
          return { current: null, project: null, appearances: null, byFolio };
        });
      },

      setColourBy: (colourBy) => set({ colourBy }),

      create: async (path, title) => {
        const r = await commands.projectCreate(path, title ?? "");
        if (r.status === "error") {
          set({ error: "That folder could not be made a Project." });
          return false;
        }
        await useFolioStore.getState().refreshTree();
        await get().refresh();
        await get().enter(path);
        return true;
      },

      save: async (patch) => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectWrite(
          current,
          patch.title ?? null,
          patch.target === undefined ? null : (patch.target ?? 0),
          patch.deadline === undefined ? null : (patch.deadline ?? ""),
        );
        if (r.status === "ok") set({ project: r.data });
      },

      include: async (rel, include) => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectInclude(current, rel, include);
        if (r.status === "ok") set({ project: r.data });
      },

      card: async (note, patch) => {
        const { current } = get();
        if (!current) return;
        // The Note in the editor is edited through the editor: see `throughEditor`.
        if (await throughEditor(note)) {
          setProperties(patch);
          patchRow(note, tidyCard(patch));
          await useEditorStore.getState().saveNow();
          return;
        }
        // As for a thread or a View's cell: typing not yet on disk goes there first, or the
        // editor's next save and this write are two versions of one note (WP-5.13).
        await saveIfOpen(note);
        const r = await commands.projectCardWrite(
          current,
          note,
          patch.synopsis ?? null,
          patch.label ?? null,
          patch.status ?? null,
        );
        if (r.status === "ok") set({ project: r.data });
      },

      cell: async (note, key, value) => {
        const { current } = get();
        if (!current) return;
        // The card's three have a writer of their own, which keeps a synopsis's line breaks.
        if (key === "synopsis" || key === "status" || key === "label") {
          return get().card(note, { [key]: value });
        }
        const type = key === "type" ? { noteType: value.trim().toLowerCase() } : {};
        if (await throughEditor(note)) {
          setProperties({ [key]: value });
          patchRow(note, type);
          await useEditorStore.getState().saveNow();
          return;
        }
        await saveIfOpen(note);
        const r = await commands.viewCellWrite(note, key, value);
        if (r.status === "error") {
          set({ error: describeFolioError(r.error) });
          return;
        }
        patchRow(note, type);
      },

      shift: async (notes, offset) => {
        const { current, project } = get();
        if (!current || !project) return;
        const rels = notes
          .filter((n) => n.startsWith(`${current}/`))
          .map((n) => n.slice(current.length + 1));
        const order = shiftOrder(project, rels, offset);
        if (!order) return;
        const r = await commands.projectOrder(current, order);
        if (r.status === "ok") set({ project: r.data });
      },

      setThreads: async (threads) => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectThreadsWrite(current, threads);
        if (r.status === "ok") set({ project: r.data });
      },

      noteThreads: async (note, threads) => {
        const { current } = get();
        if (!current) return;
        if (await throughEditor(note)) {
          setProperties({ threads });
          patchRow(note, { threads });
          await useEditorStore.getState().saveNow();
          return;
        }
        await saveIfOpen(note);
        const r = await commands.projectNoteThreads(current, note, threads);
        if (r.status === "ok") set({ project: r.data });
      },

      renameThread: async (from, to) => {
        const { current } = get();
        if (!current) return;
        // Any document in the Project may be rewritten, so whichever is open is saved.
        await saveIfOpen(`${current}/`);
        const r = await commands.projectThreadRename(current, from, to);
        if (r.status !== "ok") return;
        set({ project: r.data });
        // A selected Thread is selected by its name, so the selection follows it.
        const desk = useDeskStore.getState();
        desk.selectOnly(threadRenamed(desk.selection, from, to));
        // The Note in the editor may be one of those just rewritten. It was saved above, so
        // what it holds is only stale: read it again, or its next save would be refused as a
        // conflict with a change AML made itself.
        const editor = useEditorStore.getState();
        if (editor.path?.startsWith(`${current}/`) && !editor.dirty && !editor.conflict) {
          await editor.reloadFromDisk();
        }
      },

      addBible: async () => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectBibleCreate(current);
        if (r.status !== "ok") return;
        set({ project: r.data });
        // Appearances is the lens a story bible adds, so that is where it is first seen.
        useDeskStore.getState().setLens("appearances");
        useViewsStore.getState().close();
        useLayoutStore.getState().setLayout("desk");
        // It made Templates, Types and Views: everything that lists them has to look again.
        void useFolioStore.getState().refreshTree();
        void useTemplatesStore.getState().refresh();
        void useTypesStore.getState().refresh();
        void useViewsStore.getState().refresh();
      },

      loadAppearances: async () => {
        const { current, project } = get();
        if (!current || !project?.bible) {
          set({ appearances: null });
          return;
        }
        const r = await commands.projectAppearances(current);
        if (r.status === "ok" && get().current === current) {
          set({ appearances: withJustMade(r.data.rows, project.bible) });
        }
      },

      newBibleNote: async (type, raw) => {
        const bible = get().project?.bible;
        const name = fileNameFor(raw);
        if (!bible || !name) return null;
        const folio = useFolioStore.getState();
        const dir = `${bible}/${type}`;
        // A second Mara is `Mara 2`, as a second document would be, rather than nothing
        // happening: a name typed and Entered should always leave something to see.
        const path = joinPath(dir, freeName(folio.tree, dir, name, ".md"));
        const title = noteTitle(path) === name ? raw.trim() : noteTitle(path);
        const r = await commands.noteFromTemplate(path, type, {
          title,
          date: todayIso(),
          time: nowTime(),
        });
        if (r.status !== "ok") return null;
        // A Type with no Template makes an empty note; it is still a note of that Type.
        const templated = useTemplatesStore
          .getState()
          .list.some((t) => t.name.toLowerCase() === type.toLowerCase());
        if (!templated) await commands.viewCellWrite(path, "type", type);
        await folio.refreshTree();
        // The rows are read from the index, which hears of a new file from the watcher a
        // moment later. Until it does, the note is shown as what it certainly is: made, of
        // this Type, and not in the manuscript yet.
        justMade.set(path, { path, title, type: type.toLowerCase(), documents: [] });
        await get().loadAppearances();
        return path;
      },

      addDocument: (name, parent, anchor) => addItem(set, get, "note", name, parent, anchor),
      addPart: (name, parent) => addItem(set, get, "folder", name, parent),

      renameItem: async (item, raw) => {
        const name = fileNameFor(raw);
        if (!name || name === item.name) return false;
        const folio = useFolioStore.getState();
        const dir = parentDir(item.path);
        const ext = item.kind === "note" ? ".md" : "";
        // Changing only the case of a name is not a collision with itself.
        const file =
          name.toLowerCase() === item.name.toLowerCase()
            ? `${name}${ext}`
            : freeName(folio.tree, dir, name, ext);
        // The manifest follows through `followRename` below, as it does for any rename.
        return folio.rename(item.path, joinPath(dir, file));
      },

      drop: async (from, to, before) => {
        const { project } = get();
        if (project) await apply(set, get, dropPlan(project, from, to, before));
      },

      nest: async (from, folder) => {
        const { project } = get();
        if (project) await apply(set, get, nestPlan(project, from, folder));
      },

      insertAfter: async (afterRel, rel) => {
        const { current, project } = get();
        if (!current || !project) return;
        const order = project.binder.map((i) => i.rel).filter((r) => r !== rel);
        const at = order.indexOf(afterRel);
        order.splice(at === -1 ? order.length : at + 1, 0, rel);
        const r = await commands.projectOrder(current, order);
        if (r.status === "ok") set({ project: r.data });
      },
    }),
    {
      name: "aml.project",
      version: 2,
      partialize: (s) => ({ byFolio: s.byFolio, colourBy: s.colourBy }),
      migrate: migrateProject,
    },
  ),
);

/**
 * A device that coloured its cards by Label (version 1) now colours them by Type: Label is
 * retired, and Type is the colour a note already has everywhere else (WP-5.12). Nothing in
 * any Folio is touched by this; it is one word kept on this device.
 */
export function migrateProject(persisted: unknown, version: number): unknown {
  const state = (persisted ?? {}) as { colourBy?: string };
  if (version < 2 && state.colourBy === "label") return { ...state, colourBy: "type" };
  return persisted;
}

/**
 * Bible notes made in this run that the index may not have reported yet, by path. Kept out
 * of the store's state because it is only ever a patch over what Rust returns.
 */
const justMade = new Map<string, AppearanceRow>();

/** `rows` with the notes made a moment ago that the index has not caught up with. */
function withJustMade(rows: AppearanceRow[], bible: string): AppearanceRow[] {
  const tree = useFolioStore.getState().tree;
  const out = [...rows];
  for (const [path, row] of justMade) {
    // Reported now, or gone again (trashed, renamed, another Project's): nothing to patch.
    const waiting =
      path.startsWith(`${bible}/`) && !rows.some((r) => r.path === path) && findNode(tree, path);
    if (waiting) out.push(row);
    else justMade.delete(path);
  }
  return out;
}

/**
 * Makes a document or a part and writes the Binder's order with it in its place. The order
 * is worked out from the Binder as it stands when the file exists, not as it stood when the
 * name was typed: several names Entered quickly arrive here one after another, and each has
 * to land after the one before it.
 */
async function addItem(
  set: (patch: Partial<ProjectState>) => void,
  get: () => ProjectState,
  kind: "note" | "folder",
  raw: string,
  parent: string,
  anchor?: string,
): Promise<string | null> {
  const { current } = get();
  const name = fileNameFor(raw);
  if (!current || !name) return null;
  const folio = useFolioStore.getState();
  const dir = parent ? `${current}/${parent}` : current;
  const path =
    kind === "note"
      ? await folio.createNote(dir, name, { open: false })
      : await folio.createFolder(dir, name);
  const project = get().project;
  if (!path || !project || get().current !== current) return path;
  const order = orderWith(project, path.slice(current.length + 1), parent, anchor);
  const r = await commands.projectOrder(current, order);
  if (r.status === "ok" && get().current === current) set({ project: r.data });
  return path;
}

/**
 * A Project's manifest names its documents by path, so a rename has to be followed there or
 * the renamed document becomes one the manifest has never heard of — it loses its place in
 * the Binder and goes back into the compile. This is asked before the entry moves (the
 * Binder as it stands is what says where the item was) and its answer is run afterwards.
 *
 * It follows any rename inside one Project, whoever asked for it: the Binder, a card, the
 * Folio tree, or an `Untitled` note naming itself. A move out of the Project, or into
 * another, leaves a line behind that names nothing, which the Binder already ignores.
 */
async function followRename(from: string, to: string): Promise<(() => Promise<void>) | null> {
  const { list, current, project } = useProjectStore.getState();
  const owner = projectOf(list, from)?.path;
  if (!owner || projectOf(list, to)?.path !== owner) return null;
  let before = owner === current ? project : null;
  if (!before) {
    const r = await commands.projectRead(owner);
    if (r.status !== "ok") return null;
    before = r.data;
  }
  const plan = renamePlan(before, from.slice(owner.length + 1), to.slice(owner.length + 1));
  if (!plan) return null;
  return async () => {
    let after = await commands.projectOrder(owner, plan.order);
    for (const moved of plan.excluded) {
      await commands.projectInclude(owner, moved.to, false);
      after = await commands.projectInclude(owner, moved.from, true);
    }
    if (after.status === "ok" && useProjectStore.getState().current === owner) {
      useProjectStore.setState({ project: after.data });
    }
  };
}
renameFollowers.push(followRename);

/** The Types a story bible starts with, each with a Template it seeded (`bible.rs`). */
const BIBLE_TYPES = ["character", "place", "faction", "item"];

/**
 * Where *New Character Note* puts its note (WP-5.13): in the story bible of the Project you
 * are in, or of the Project the open note belongs to — `bible/character/`, the folder
 * Appearances' own *+ Character* uses. Made beside the open note, as every other Template's
 * note is, a character landed in the manuscript: in the Binder and the word count, and in
 * neither Appearances nor the Cast, which read only the bible.
 */
async function bibleHome(template: TemplateInfo): Promise<string | null> {
  const type = (template.noteType ?? template.name).toLowerCase();
  if (!BIBLE_TYPES.includes(type)) return null;
  const { current, project, list } = useProjectStore.getState();
  const owner = projectOf(list, useEditorStore.getState().path)?.path ?? null;
  for (const path of new Set([current, owner])) {
    if (!path) continue;
    const loaded = project?.path === path ? project : null;
    const read = loaded ? null : await commands.projectRead(path);
    const bible = loaded ? loaded.bible : read?.status === "ok" ? read.data.bible : null;
    if (bible) return `${bible}/${type}`;
  }
  return null;
}
templateHomes.push(bibleHome);
/** What is selected on the Desk is selected by path, so it follows a rename too. */
renameFollowers.push(async (from, to) => {
  const project = useProjectStore.getState().current;
  if (!project) return null;
  return async () => {
    const desk = useDeskStore.getState();
    desk.selectOnly(renamed(desk.selection, from, to, project));
  };
});

/**
 * Carries out a drop: the file move first, because a rename that failed must not leave an
 * order pointing at somewhere the note never went.
 */
async function apply(
  set: (patch: Partial<ProjectState>) => void,
  get: () => ProjectState,
  plan: DropPlan | null,
): Promise<void> {
  const { current } = get();
  if (!plan || !current) return;
  if (plan.move && !(await useFolioStore.getState().rename(plan.move.from, plan.move.to))) return;
  const r = await commands.projectOrder(current, plan.order);
  if (r.status === "ok") set({ project: r.data });
}

/**
 * Whether an edit to `note`'s card is to be made through the editor, and — when the editor
 * is only on its way to holding that Note — waits until it does.
 *
 * On the Desk the selected Note is the one in the editor (WP-5.12), so the card being edited
 * is, as a rule, the open note's. Written from Rust, the file would change under the editor
 * and the editor's next save be refused as a conflict with a change AML made itself. So a
 * card of the Note in the editor is edited the way the Properties panel edits it; Rust
 * writes only the cards of Notes that are not open.
 *
 * A Note just selected is not in the editor yet — the selection waits a moment before
 * loading, and reading takes another. A card edited in that gap is still the selected
 * Note's, so this asks for it now and waits for it, rather than writing the file from Rust
 * a moment before the editor reads it.
 */
async function throughEditor(note: string): Promise<boolean> {
  if (isLoaded(note)) return true;
  const tabs = useTabsStore.getState();
  const wanted = () => {
    const t = useTabsStore.getState();
    return t.transient ?? t.current().active;
  };
  const onDesk =
    useLayoutStore.getState().layout === "desk" &&
    onlyNote(useDeskStore.getState().selection) === note;
  if (wanted() !== note) {
    if (!onDesk) return false;
    tabs.setTransient(note);
    if (wanted() !== note) return false;
  }
  const started = Date.now();
  let held: number | null = null;
  return new Promise((resolve) => {
    const look = () => {
      if (isLoaded(note)) return resolve(true);
      const now = Date.now();
      if (wanted() !== note || now - started > LOAD_PATIENCE_MS) return resolve(false);
      // Read, but in no editor: nothing is mounted to hold it (a View has the centre).
      if (useEditorStore.getState().path === note) {
        held ??= now;
        if (now - held > MOUNT_PATIENCE_MS) return resolve(false);
      }
      setTimeout(look, 15);
    };
    look();
  });
}
/** How long a card edit waits for its Note to reach the editor before Rust writes it. */
const LOAD_PATIENCE_MS = 2000;
/** How long it waits for an editor to be built around a note that has been read. */
const MOUNT_PATIENCE_MS = 300;

/** A card's fields as the index will report them once it has heard of the save. */
function tidyCard(patch: { synopsis?: string; label?: string; status?: string }) {
  const out: Partial<BinderItem> = {};
  if (patch.synopsis !== undefined) out.synopsis = patch.synopsis.trim();
  if (patch.label !== undefined) out.label = patch.label.trim();
  if (patch.status !== undefined) out.status = patch.status.trim();
  return out;
}

/**
 * Shows an edit made through the editor on the Binder's row at once. The Project is read
 * from the index, which hears of the save from the watcher a moment later; until it does,
 * every lens would show the card as it was.
 */
function patchRow(note: string, patch: Partial<BinderItem>): void {
  useProjectStore.setState((s) => {
    if (!s.project) return s;
    const lanes = [...s.project.threads];
    for (const thread of patch.threads ?? []) if (!lanes.includes(thread)) lanes.push(thread);
    return {
      project: {
        ...s.project,
        threads: lanes,
        binder: s.project.binder.map((i) => (i.path === note ? { ...i, ...patch } : i)),
      },
    };
  });
}

/**
 * Saves the note in the editor first when it is `path`, or is under `path` when that is a
 * folder (`…/`). A document's threads are written into its file from Rust, and unsaved
 * typing must already be in that file — otherwise the editor's next save would be refused
 * as a conflict with a change AML made itself.
 */
async function saveIfOpen(path: string): Promise<void> {
  const editor = useEditorStore.getState();
  if (!editor.path || !editor.dirty) return;
  if (path.endsWith("/") ? editor.path.startsWith(path) : editor.path === path) {
    await editor.saveNow();
  }
}

/** The Project holding `path`, or null. Reads the list already in the store. */
export function projectOf(list: ProjectInfo[], path: string | null): ProjectInfo | null {
  if (!path) return null;
  return (
    list
      .filter((p) => path.startsWith(`${p.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0] ?? null
  );
}
