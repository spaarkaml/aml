import { create } from "zustand";
import { commandRegistry } from "@/features/commands/registry";
import { nowTime, todayIso } from "@/features/daily/dates";
import { useEditorStore } from "@/features/editor/store";
import { describeFolioError } from "@/features/folio/errors";
import { useFolioStore } from "@/features/folio/store";
import { useProjectStore } from "@/features/project/store";
import { useTemplatesStore } from "@/features/templates/store";
import { useTypesStore } from "@/features/types/store";
import { commands, type View, type ViewRows } from "@/ipc";
import { defaultColumns, nameFor } from "./view";

interface ViewsState {
  /** Every View in the Folio, by name. */
  list: View[];
  /** The View on screen, as it is being worked on; null when the screen is closed. */
  view: View | null;
  rows: ViewRows | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clear: () => void;
  open: (id: string) => Promise<void>;
  close: () => void;
  /** Makes a View from a query, with columns guessed from it, and opens it. */
  create: (query?: string, name?: string) => Promise<string | null>;
  /** Changes the open View, saves it and runs it again. */
  update: (patch: Partial<Omit<View, "id">>) => Promise<void>;
  /** Runs a query in the open View without saving it — what typing in the query field does. */
  preview: (query: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Runs the open View again: the Folio changed, and the table should say what it says now. */
  rerun: () => Promise<void>;
  /** Makes a note of `type` called `name` in `dir`, from that Type's Template; it is a new row. */
  addRow: (type: string, dir: string, name: string) => Promise<string | null>;
  /** Writes one cell to the note's front matter and shows what the table now says. */
  setCell: (path: string, key: string, value: string) => Promise<void>;
}

let unregister: (() => void) | null = null;

/** "Open View: Cast" for each View, rebuilt whenever the list changes. */
function syncCommands(list: View[]): void {
  unregister?.();
  unregister = null;
  if (list.length === 0) return;
  unregister = commandRegistry.register(
    ...list.map((v) => ({
      id: `view.open.${v.id}`,
      title: `Open View: ${v.name}`,
      group: "View",
      run: () => void useViewsStore.getState().open(v.id),
    })),
  );
}

/** Rows for `view`, or the reason there are none. */
async function rowsFor(view: View, query = view.query): Promise<Partial<ViewsState>> {
  const r = await commands.viewRows(query, view.columns, view.sort);
  if (r.status === "error") return { rows: null, error: describeFolioError(r.error) };
  return { rows: r.data, error: null };
}

/**
 * Views (WP-7.6). The list is the Folio's (`.aml/views/`, synced); which one is open is only
 * where you are looking, so it is not kept anywhere.
 */
export const useViewsStore = create<ViewsState>((set, get) => ({
  list: [],
  view: null,
  rows: null,
  loading: false,
  error: null,

  refresh: async () => {
    const r = await commands.viewsList();
    if (r.status !== "ok") return;
    set({ list: r.data });
    syncCommands(r.data);
    // The open View may have been changed or deleted on the other machine.
    const open = get().view;
    if (open && !r.data.some((v) => v.id === open.id)) set({ view: null, rows: null });
  },

  clear: () => {
    set({ list: [], view: null, rows: null, error: null });
    syncCommands([]);
  },

  open: async (id) => {
    const view = get().list.find((v) => v.id === id);
    if (!view) return;
    // One screen has the page at a time.
    useProjectStore.getState().show(null);
    set({ view, rows: null, loading: true, error: null });
    const result = await rowsFor(view);
    if (get().view?.id === id) set({ ...result, loading: false });
  },

  close: () => set({ view: null, rows: null, error: null }),

  create: async (query = "", name) => {
    const q = query.trim();
    const r = await commands.viewWrite({
      id: "",
      name: name?.trim() || nameFor(q),
      query: q,
      sort: "",
      columns: defaultColumns(q, useTypesStore.getState().list),
    });
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return null;
    }
    // The new one is whichever id was not there before.
    const before = new Set(get().list.map((v) => v.id));
    const made = r.data.find((v) => !before.has(v.id));
    set({ list: r.data });
    syncCommands(r.data);
    if (!made) return null;
    await get().open(made.id);
    return made.id;
  },

  update: async (patch) => {
    const current = get().view;
    if (!current) return;
    const next: View = { ...current, ...patch };
    set({ view: next });
    const saved = await commands.viewWrite(next);
    if (saved.status === "error") {
      set({ error: describeFolioError(saved.error) });
      return;
    }
    set({ list: saved.data });
    syncCommands(saved.data);
    const result = await rowsFor(next);
    if (get().view?.id === next.id) set(result);
  },

  preview: async (query) => {
    const current = get().view;
    if (!current) return;
    const result = await rowsFor(current, query);
    if (get().view?.id === current.id) set(result);
  },

  remove: async (id) => {
    const r = await commands.viewDelete(id);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return;
    }
    set((s) => ({
      list: r.data,
      ...(s.view?.id === id ? { view: null, rows: null } : {}),
    }));
    syncCommands(r.data);
  },

  rerun: async () => {
    const current = get().view;
    if (!current) return;
    const result = await rowsFor(current);
    if (get().view?.id === current.id) set(result);
  },

  addRow: async (type, dir, name) => {
    const clean = name.trim().replace(/[/\\]/g, "-");
    if (!clean) return null;
    const path = dir ? `${dir}/${clean}.md` : `${clean}.md`;
    // The Template that declares this Type, whatever it is called: a Type is `chapter` and
    // its Template may be `Chapter.md`.
    const templates = useTemplatesStore.getState().list;
    const template =
      templates.find((t) => (t.noteType ?? "").toLowerCase() === type) ??
      templates.find((t) => t.name.toLowerCase() === type);
    const made = await commands.noteFromTemplate(path, template?.name ?? type, {
      title: clean,
      date: todayIso(),
      time: nowTime(),
    });
    if (made.status === "error") {
      set({ error: describeFolioError(made.error) });
      return null;
    }
    // With no Template the note starts empty; it is still a note of that Type, and has to
    // say so or it would not be in the View it was added to.
    if (!template) await commands.viewCellWrite(path, "type", type);
    await useFolioStore.getState().refreshTree();
    await get().rerun();
    return path;
  },

  setCell: async (path, key, value) => {
    const view = get().view;
    if (!view) return;
    // The note may be open with edits not yet on disk; the write checks the file it read, so
    // AML's own unsaved text has to get there first.
    const editor = useEditorStore.getState();
    if (editor.path === path && editor.dirty) await editor.saveNow();
    const r = await commands.viewCellWrite(path, key, value);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return;
    }
    // The index has not seen the write yet — the watcher is still on its way — so the cell
    // just edited is overlaid with what was written. Everything else is still the index's.
    const column = view.columns.findIndex((c) => c.toLowerCase() === key.toLowerCase());
    const text = value.trim();
    set((s) => ({
      error: null,
      rows: s.rows
        ? {
            ...s.rows,
            rows: s.rows.rows.map((row) =>
              row.path === path && column !== -1
                ? {
                    ...row,
                    cells: row.cells.map((cell, i) => (i === column ? (text ? [text] : []) : cell)),
                  }
                : row,
            ),
          }
        : s.rows,
    }));
  },
}));
