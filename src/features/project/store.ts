import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nowTime, todayIso } from "@/features/daily/dates";
import { fileNameFor } from "@/features/editor/autoTitle";
import { useEditorStore } from "@/features/editor/store";
import { findNode, freeName, renameFollowers, useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { templateHomes, useTemplatesStore } from "@/features/templates/store";
import { useTypesStore } from "@/features/types/store";
import { useViewsStore } from "@/features/views/store";
import {
  type AppearanceRow,
  type BinderItem,
  commands,
  type Project,
  type ProjectInfo,
  type TemplateInfo,
} from "@/ipc";
import { joinPath, noteTitle, parentDir } from "@/lib/paths";
import { type DropPlan, dropPlan, nestPlan, orderWith, renamePlan } from "./project";

/** Which Project screen is up, if any. */
export type ProjectScreen = "dashboard" | "corkboard" | "threads" | "appearances" | null;
/** What the Corkboard tints its cards by. */
export type ColourBy = "label" | "status" | "none";

interface ProjectState {
  /** Every Project in the Folio, for the Overview and the Browser. */
  list: ProjectInfo[];
  /** The Folio these belong to, so the Project you were in is remembered per Folio. */
  root: string | null;
  byFolio: Record<string, string>;
  /** The Project being worked in — the Binder replaces the Browser while it is set. */
  current: string | null;
  project: Project | null;
  screen: ProjectScreen;
  /** The story bible against the manuscript, as last read; null until it has been (WP-5.9). */
  appearances: AppearanceRow[] | null;
  colourBy: ColourBy;
  error: string | null;

  setRoot: (root: string | null) => void;
  refresh: () => Promise<void>;
  clear: () => void;
  /** Opens a Project: the Binder in the Browser, the dashboard in the page. */
  enter: (path: string, screen?: ProjectScreen) => Promise<void>;
  leave: () => void;
  show: (screen: ProjectScreen) => void;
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
      screen: null,
      appearances: null,
      colourBy: "status",
      error: null,

      setRoot: (root) => {
        const current = root ? (get().byFolio[root] ?? null) : null;
        set({ root, current, project: null, screen: null });
        if (root) {
          void get().refresh();
          if (current) void get().enter(current, null);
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
        else set({ current: null, project: null, screen: null });
      },

      clear: () =>
        set({ list: [], current: null, project: null, screen: null, error: null, root: null }),

      enter: async (path, screen = "dashboard") => {
        const r = await commands.projectRead(path);
        if (r.status === "error") {
          set({ error: "That Project could not be opened." });
          return;
        }
        const { root } = get();
        set((s) => ({
          current: path,
          project: r.data,
          screen,
          error: null,
          byFolio: root ? { ...s.byFolio, [root]: path } : s.byFolio,
        }));
        useLayoutStore.getState().setLeftView("folio");
      },

      leave: () => {
        const { root } = get();
        set((s) => {
          const byFolio = { ...s.byFolio };
          if (root) delete byFolio[root];
          return { current: null, project: null, screen: null, byFolio };
        });
      },

      show: (screen) => set({ screen }),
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

      setThreads: async (threads) => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectThreadsWrite(current, threads);
        if (r.status === "ok") set({ project: r.data });
      },

      noteThreads: async (note, threads) => {
        const { current } = get();
        if (!current) return;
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
        if (r.status === "ok") set({ project: r.data });
      },

      addBible: async () => {
        const { current } = get();
        if (!current) return;
        const r = await commands.projectBibleCreate(current);
        if (r.status !== "ok") return;
        set({ project: r.data, screen: "appearances" });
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
      version: 1,
      partialize: (s) => ({ byFolio: s.byFolio, colourBy: s.colourBy }),
    },
  ),
);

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
