import { isNumeric, type Sort, sortOf } from "@/features/views/view";
import type { BinderItem, Project } from "@/ipc";
import { ALL_LOOSE, groupsOf } from "./project";

/**
 * The Outliner's table (WP-5.12): the Project's documents in Binder order, one row each,
 * with the columns a writer outlines by. Worked out here, from the Binder Rust has already
 * reconciled against the folder, so the order and the compile tick are the Binder's and not a
 * second opinion — which is what a View of the same documents could never promise.
 */

/** Columns the Binder itself carries; everything else is a front-matter key read from the index. */
export const IN_COMPILE = "compile";
export const TARGET = "target_words";

/** What a Project's Outliner starts with: the Binder's own facts, and the Project's targets. */
export const DEFAULT_COLUMNS = ["synopsis", "type", "status", "words", TARGET, IN_COMPILE];

const LABELS: Record<string, string> = {
  [IN_COMPILE]: "In compile",
  [TARGET]: "Target",
};

/** A column's heading: *In compile* and *Target* have names of their own, the rest read as a View's do. */
export function outlineLabel(key: string, fallback: (key: string) => string): string {
  return LABELS[key.toLowerCase()] ?? fallback(key);
}

/** Keys the Binder answers itself: asking the index for them would be a second answer. */
const FROM_BINDER = new Set(["synopsis", "type", "status", "words", IN_COMPILE]);

/** The columns that have to be read from the index. */
export function indexColumns(columns: string[]): string[] {
  return columns.filter((c) => !FROM_BINDER.has(c.toLowerCase()));
}

/** Values the index holds for the notes under a Project: `path → key → values`. */
export type Extras = Map<string, Map<string, string[]>>;

export interface OutlineRow {
  path: string;
  rel: string;
  title: string;
  item: BinderItem;
  cells: string[][];
  /** The part this document is under, when it is the first of that part's documents. */
  part: string | null;
}

/** One cell as the table holds it: the values it reads as. */
function cellOf(item: BinderItem, key: string, extras: Extras): string[] {
  const nonEmpty = (v: string) => (v.trim() ? [v.trim()] : []);
  switch (key.toLowerCase()) {
    case "synopsis":
      return nonEmpty(item.synopsis);
    case "type":
      return nonEmpty(item.noteType);
    case "status":
      return nonEmpty(item.status);
    case "words":
      return [String(item.words)];
    case IN_COMPILE:
      return [item.include ? "1" : "0"];
    default:
      return extras.get(item.path)?.get(key.toLowerCase()) ?? [];
  }
}

/** The Project's documents as rows, in Binder order, each part's first row carrying its name. */
export function outlineRows(
  project: Project | null,
  columns: string[],
  extras: Extras,
): OutlineRow[] {
  const groups = groupsOf(project);
  // A Project with no parts is one list; "Documents" over all of it says nothing.
  const headed = groups.some((g) => g.part !== null);
  const heads = new Map<string, string>();
  if (headed) {
    for (const g of groups) {
      const first = g.items[0];
      if (first && g.name !== ALL_LOOSE) heads.set(first.path, g.name);
    }
  }
  return groups
    .flatMap((g) => g.items)
    .map((item) => ({
      path: item.path,
      rel: item.rel,
      title: item.name,
      item,
      cells: columns.map((c) => cellOf(item, c, extras)),
      part: heads.get(item.path) ?? null,
    }));
}

/**
 * What a click on a heading asks for: that column ascending, then descending, then — the
 * third click — nothing, which is the Binder's order again. A View has only two states
 * because a table of search results has no order of its own to go back to; this one does.
 */
export function nextOutlineSort(sort: string, key: string): string {
  const current = sortOf(sort);
  if (sort === "" || current.key !== key) return key;
  return current.descending ? "" : `-${key}`;
}

/** The sort as the table draws it: nothing sorted is no column at all, not Title. */
export function outlineSort(sort: string): Sort {
  return sort === "" ? { key: "", descending: false } : sortOf(sort);
}

const compare = (a: string, b: string): number => {
  const [x, y] = [Number(a), Number(b)];
  return a !== "" && b !== "" && Number.isFinite(x) && Number.isFinite(y)
    ? x - y
    : a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
};

/** The rows sorted by `sort`; an empty sort leaves Binder order alone. Empty cells go last either way. */
export function sortOutline(rows: OutlineRow[], columns: string[], sort: string): OutlineRow[] {
  if (sort === "") return rows;
  const { key, descending } = sortOf(sort);
  const at = columns.indexOf(key);
  const value = (r: OutlineRow) => (key === "title" ? r.title : (r.cells[at] ?? []).join(", "));
  if (key !== "title" && at === -1) return rows;
  const numeric = isNumeric(key);
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const [x, y] = [value(a.row), value(b.row)];
      if (!numeric && (x === "" || y === "")) return x === y ? a.i - b.i : x === "" ? 1 : -1;
      const order = compare(x, y);
      return (descending ? -order : order) || a.i - b.i;
    })
    .map(({ row }) => row);
}
