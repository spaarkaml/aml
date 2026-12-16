import type { BinderItem, Project } from "@/ipc";
import { groupsOf } from "./project";

/**
 * Everything the Threads screen works out from a Project (WP-5.10), kept apart from the
 * component for the same reason `project.ts` is: every figure on screen has a test.
 *
 * A plot thread is nothing but a name in a document's own `threads:` front matter, so there
 * is no thread to look up — only documents that say they are on one. The screen is a grid
 * of those: the Binder's top level across, the threads down, and what matters most in it is
 * the cells with nothing in them.
 */

/** One column: a part with the documents under it, or a run of documents in no part. */
export interface Column {
  /** The part, or null for documents at the top of the Project. */
  part: BinderItem | null;
  /** What tells two columns apart: the part's path, or that of the run's first document. */
  key: string;
  /** Its heading — the part's name, or what the Corkboard calls documents in no part. */
  name: string;
  documents: BinderItem[];
}

/** One lane: a thread, or the last lane, for the documents that are on none. */
export interface Lane {
  /** The thread's name; null for the lane of documents on no thread. */
  thread: string | null;
  name: string;
}

export const NO_THREAD = "No thread";

/**
 * The top level of the Binder, in order, cut exactly as the Corkboard cuts it (`groupsOf`):
 * a part is one column holding every document under it, however deeply — a sub-part is still
 * that part of the book — and documents in no part that stand together share one.
 *
 * They used to have a column each, which made a brainstorm of twenty loose cards a table
 * twenty columns wide with one card in each. A Project with no parts is therefore a single
 * column, and its threads have no gaps to count until the book has parts to be absent from.
 */
export function columnsOf(project: Project | null): Column[] {
  return groupsOf(project).map((group) => ({
    part: group.part,
    key: group.part?.rel ?? group.items[0]?.rel ?? "",
    name: group.name,
    documents: group.items,
  }));
}

/** The threads in lane order, then the lane for documents on none of them. */
export function lanesOf(project: Project | null): Lane[] {
  const lanes: Lane[] = (project?.threads ?? []).map((thread) => ({ thread, name: thread }));
  lanes.push({ thread: null, name: NO_THREAD });
  return lanes;
}

/** True when `item` belongs in the lane `thread`: on it, or on nothing for the last lane. */
export function isOn(item: BinderItem, thread: string | null): boolean {
  return thread === null ? item.threads.length === 0 : item.threads.includes(thread);
}

/** The documents of one column that sit in one lane, in Binder order. */
export function cellOf(column: Column, thread: string | null): BinderItem[] {
  return column.documents.filter((d) => isOn(d, thread));
}

export interface ThreadStats {
  /** Columns with at least one document on the thread. */
  present: number;
  /** Every column in the Project. */
  total: number;
  /** The longest run of columns the thread is missing from once it has begun. */
  longestGap: number;
}

/**
 * Where a thread is and where it is not, counted in columns rather than cards: three scenes
 * in one chapter are one appearance, and what a writer is looking for is the chapters it
 * skips.
 *
 * A gap is counted from the thread's first appearance on, to the end of the book. The
 * columns before a thread begins are not a gap — a subplot that starts in the second act
 * has not gone quiet in the first — but the ones after its last card are: that is the
 * thread that never reaches the last act.
 */
export function threadStats(columns: Column[], thread: string | null): ThreadStats {
  let present = 0;
  let longestGap = 0;
  let run = 0;
  for (const column of columns) {
    if (cellOf(column, thread).length > 0) {
      present += 1;
      run = 0;
    } else if (present > 0) {
      run += 1;
      longestGap = Math.max(longestGap, run);
    }
  }
  return { present, total: columns.length, longestGap };
}

/** A lane header's figures: "in 9 of 24 · longest gap 6". */
export function describeStats(stats: ThreadStats): string {
  const base = `in ${stats.present} of ${stats.total}`;
  return stats.longestGap > 0 ? `${base} · longest gap ${stats.longestGap}` : base;
}

/** Thread names as they are kept: trimmed, the empty ones dropped, each listed once. */
export function tidyThreads(threads: Iterable<string>): string[] {
  const out: string[] = [];
  for (const raw of threads) {
    const thread = raw.trim();
    if (thread && !out.includes(thread)) out.push(thread);
  }
  return out;
}

/**
 * A document's threads after its card is dragged from one lane to another: it leaves the
 * thread it was dragged from and joins the one it is dropped on, in the same place in its
 * list. `null` is the lane for documents on no thread — from there a card only joins, and
 * dropped there it only leaves.
 */
export function moveBetween(threads: string[], from: string | null, to: string | null): string[] {
  if (from === to) return tidyThreads(threads);
  if (to === null) return tidyThreads(threads.filter((t) => t !== from));
  if (from === null || !threads.includes(from)) return tidyThreads([...threads, to]);
  return tidyThreads(threads.map((t) => (t === from ? to : t)));
}

/** A document's threads with `thread` put on if it was off and taken off if it was on. */
export function toggleThread(threads: string[], thread: string): string[] {
  return threads.includes(thread)
    ? tidyThreads(threads.filter((t) => t !== thread))
    : tidyThreads([...threads, thread]);
}

/**
 * The lane order with `thread` moved one place up (`-1`) or down (`1`). Null when it is
 * already at that end. The whole order comes back, so a thread the manifest had not listed
 * yet is written down where it has been standing.
 */
export function shiftThread(threads: string[], thread: string, by: -1 | 1): string[] | null {
  const at = threads.indexOf(thread);
  const to = at + by;
  if (at === -1 || to < 0 || to >= threads.length) return null;
  const order = [...threads];
  order.splice(at, 1);
  order.splice(to, 0, thread);
  return order;
}

/** How many documents are on a thread — what removing it would rewrite. */
export function documentsOn(project: Project | null, thread: string): number {
  return (project?.binder ?? []).filter((i) => i.kind === "note" && i.threads.includes(thread))
    .length;
}

/** The first line of a synopsis, which is all a card in a lane has room for. */
export function firstLine(synopsis: string): string {
  return (
    synopsis
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? ""
  );
}

/**
 * The lane a card moves to when it is sent `by` lanes down (`1`) or up (`-1`) from `from`,
 * among `lanes` (every thread in lane order, then `null` for the lane of no thread). Undefined
 * at the top or the bottom, where there is nowhere to go.
 */
export function neighbourLane(
  lanes: Array<string | null>,
  from: string | null,
  by: -1 | 1,
): string | null | undefined {
  const at = lanes.indexOf(from);
  return at === -1 ? undefined : lanes[at + by];
}
