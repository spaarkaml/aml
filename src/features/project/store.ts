import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nowTime, todayIso } from "@/features/daily/dates";
import { useEditorStore } from "@/features/editor/store";
import { useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { useTabsStore } from "@/features/tabs/store";
import { useTemplatesStore } from "@/features/templates/store";
import { useTypesStore } from "@/features/types/store";
import { useViewsStore } from "@/features/views/store";
import { type AppearanceRow, commands, type Project, type ProjectInfo } from "@/ipc";
import { type DropPlan, dropPlan, nestPlan } from "./project";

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
  /** Makes a bible note of `type` called `name`, from that Type's Template, and opens it. */
  newBibleNote: (type: string, name: string) => Promise<string | null>;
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
        if (r.status === "ok" && get().current === current) set({ appearances: r.data.rows });
      },

      newBibleNote: async (type, name) => {
        const bible = get().project?.bible;
        if (!bible) return null;
        const path = `${bible}/${type}/${name}.md`;
        const r = await commands.noteFromTemplate(path, type, {
          title: name,
          date: todayIso(),
          time: nowTime(),
        });
        if (r.status !== "ok") return null;
        // A Type with no Template makes an empty note; it is still a note of that Type.
        const templated = useTemplatesStore
          .getState()
          .list.some((t) => t.name.toLowerCase() === type.toLowerCase());
        if (!templated) await commands.viewCellWrite(path, "type", type);
        await useFolioStore.getState().refreshTree();
        useTabsStore.getState().open(path);
        return path;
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
