import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commands } from "@/ipc";
import { DEFAULT_COLUMNS, type Extras, indexColumns, TARGET } from "./outline";
import { useProjectStore } from "./store";

/** What a Project's Outliner shows, and how it is sorted. */
export interface Outline {
  columns: string[];
  /** A column key, `-` in front for descending; empty is Binder order. */
  sort: string;
}

interface OutlinerState {
  /**
   * Per device, and per Project in each Folio: how you like to outline a book is not a fact
   * about the book, so none of it enters the Folio (ADR-004).
   */
  byProject: Record<string, Outline>;
  /** Front-matter values the Binder does not carry — read from the index, never kept. */
  extras: Extras;
  /** Every key the Project's documents use, the most used first, for the column menu. */
  keys: string[];
  setColumns: (columns: string[]) => void;
  setSort: (sort: string) => void;
  /** Whether the Project in front is sorted by a column, and so no longer in Binder order. */
  isSorted: () => boolean;
  /** Reads the extra columns again. */
  load: () => Promise<void>;
  /** Shows a value written a moment ago, before the index has heard of it. */
  wrote: (path: string, key: string, value: string) => void;
}

/** One object, so a selector that falls back to it is not a new value every time it runs. */
const FALLBACK: Outline = { columns: DEFAULT_COLUMNS, sort: "" };

/** What identifies the Project here: the Folio's root and the Project's path. */
function keyOf(): string | null {
  const { root, current } = useProjectStore.getState();
  return current ? `${root ?? ""}\u0000${current}` : null;
}

/** The Outliner's settings for the Project in front (the defaults when it has none yet). */
export function outlineOf(byProject: Record<string, Outline>, key: string | null): Outline {
  return (key ? byProject[key] : undefined) ?? FALLBACK;
}

/** Values written a moment ago, until the index reports them or this long has passed. */
const OVERLAY_MS = 8000;
const overlay = new Map<string, { value: string; at: number }>();

export const useOutlinerStore = create<OutlinerState>()(
  persist(
    (set, get) => ({
      byProject: {},
      extras: new Map(),
      keys: [],

      setColumns: (columns) => {
        const key = keyOf();
        if (!key) return;
        set((s) => ({
          byProject: { ...s.byProject, [key]: { ...outlineOf(s.byProject, key), columns } },
        }));
        void get().load();
      },

      setSort: (sort) => {
        const key = keyOf();
        if (!key) return;
        set((s) => ({
          byProject: { ...s.byProject, [key]: { ...outlineOf(s.byProject, key), sort } },
        }));
      },

      isSorted: () => outlineOf(get().byProject, keyOf()).sort !== "",

      load: async () => {
        const { current, project } = useProjectStore.getState();
        const key = keyOf();
        if (!current || !project || !key) return;
        // The target is a column of its own; the rest are whatever was chosen from the menu.
        const wanted = [
          ...new Set([TARGET, ...indexColumns(outlineOf(get().byProject, key).columns)]),
        ];
        // Everything under the Project but its story bible, which is about the book, not in it.
        const query = `path:"${current}/"${project.bible ? ` -path:"${project.bible}/"` : ""}`;
        const r = await commands.viewRows(query, wanted, "");
        if (r.status !== "ok" || useProjectStore.getState().current !== current) return;
        const extras: Extras = new Map();
        for (const row of r.data.rows) {
          const values = new Map<string, string[]>();
          wanted.forEach((column, i) => {
            const mine = row.cells[i] ?? [];
            const wrote = overlay.get(`${row.path}\u0000${column.toLowerCase()}`);
            if (wrote && Date.now() - wrote.at < OVERLAY_MS && (mine[0] ?? "") !== wrote.value) {
              values.set(column.toLowerCase(), wrote.value ? [wrote.value] : []);
            } else {
              values.set(column.toLowerCase(), mine);
            }
          });
          extras.set(row.path, values);
        }
        set({ extras, keys: r.data.keys });
      },

      wrote: (path, key, value) => {
        const name = key.toLowerCase();
        overlay.set(`${path}\u0000${name}`, { value: value.trim(), at: Date.now() });
        set((s) => {
          const next: Extras = new Map(s.extras);
          const row = new Map(next.get(path) ?? []);
          row.set(name, value.trim() ? [value.trim()] : []);
          next.set(path, row);
          return { extras: next };
        });
      },
    }),
    {
      name: "aml.outliner",
      version: 1,
      partialize: (s) => ({ byProject: s.byProject }),
    },
  ),
);

/** The Outliner's settings for the Project in front, for a component. */
export function useOutline(): Outline {
  const key = useProjectStore((s) => (s.current ? `${s.root ?? ""}\u0000${s.current}` : null));
  return useOutlinerStore((s) => (key ? s.byProject[key] : undefined) ?? FALLBACK);
}
