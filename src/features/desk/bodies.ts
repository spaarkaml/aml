import { groupsOf, isWithinRel, statsOf } from "@/features/project/project";
import { columnsOf, type ThreadStats, threadStats } from "@/features/project/threads";
import type { BinderItem, Project } from "@/ipc";
import { noteTitle } from "@/lib/paths";
import { type OnBoard, parseRef, type Ref } from "./selection";

/**
 * What the Desk's Context panel and status bar say about what is selected (WP-5.12), worked
 * out here so that none of it is in a component. Everything is folded from the Project as it
 * was last read — nothing is stored, so nothing here can be out of date with the files.
 */

const figure = (n: number) => n.toLocaleString("en-AU");
const plural = (n: number, one: string, many = `${one}s`) => `${figure(n)} ${n === 1 ? one : many}`;

/** What the Context panel is about. */
export type Subject =
  | { kind: "nothing" }
  | { kind: "note"; path: string }
  | { kind: "thread"; name: string }
  | { kind: "part"; rel: string }
  | { kind: "idea" | "link" | "frame"; whiteboard: string; id: string }
  | { kind: "several"; refs: Ref[] };

/** One thing selected is that thing; more is "several"; a reference nobody knows is dropped. */
export function subjectOf(selection: Ref[]): Subject {
  const known = selection.filter((ref) => parseRef(ref) !== null);
  if (known.length > 1) return { kind: "several", refs: known };
  const only = parseRef(known[0] ?? "");
  return only ?? { kind: "nothing" };
}

/** A Project's words against its target, for the status bar and the goal. */
export interface Progress {
  /** Words a compile would include: what a target is a target for. */
  words: number;
  target: number | null;
  /** Whole percent of the target, uncapped; null with no target. */
  percent: number | null;
}

export function progressOf(project: Project | null): Progress {
  const words = statsOf(project).includedWords;
  const target = project?.target && project.target > 0 ? project.target : null;
  return { words, target, percent: target ? Math.round((words / target) * 100) : null };
}

/** "12,480 of 90,000 words · 14%", or just the words when the Project has no target. */
export function describeProgress(progress: Progress): string {
  if (progress.target === null) return plural(progress.words, "word");
  return `${figure(progress.words)} of ${plural(progress.target, "word")} · ${progress.percent}%`;
}

/** One part's share of the book, for the bars under "Where the words are". */
export interface PartShare {
  /** The part's path in the Project, or null for a run of documents in no part. */
  rel: string | null;
  key: string;
  name: string;
  words: number;
  /** Its words against the longest part's, 0–1: the bar's length. */
  share: number;
}

export function partShares(project: Project | null): PartShare[] {
  const groups = groupsOf(project);
  const longest = Math.max(1, ...groups.map((g) => g.words));
  return groups.map((g, i) => ({
    rel: g.part?.rel ?? null,
    key: g.part?.rel ?? `loose-${i}`,
    name: g.name,
    words: g.words,
    share: g.words / longest,
  }));
}

/** One Thread through the book: which parts it is in, and the documents on it. */
export interface ThreadRun {
  name: string;
  /** The documents on it, in Binder order. */
  documents: BinderItem[];
  /** Every document in the Project, for "5 of 9". */
  total: number;
  /** One mark per column of the Threads lens, in order: is the Thread in it. */
  strip: Array<{ key: string; name: string; present: boolean }>;
  stats: ThreadStats;
}

/** Null when the Project has no such Thread — it was removed, or renamed on another device. */
export function threadRun(project: Project | null, name: string): ThreadRun | null {
  if (!project?.threads.includes(name)) return null;
  const columns = columnsOf(project);
  const documents = project.binder.filter((i) => i.kind === "note");
  return {
    name,
    documents: documents.filter((d) => d.threads.includes(name)),
    total: documents.length,
    strip: columns.map((c) => ({
      key: c.key,
      name: c.name,
      present: c.documents.some((d) => d.threads.includes(name)),
    })),
    stats: threadStats(columns, name),
  };
}

/** A part as the Context panel shows it. */
export interface PartSummary {
  item: BinderItem;
  documents: BinderItem[];
  words: number;
  statuses: Array<{ status: string; documents: number }>;
}

export function partSummary(project: Project | null, rel: string): PartSummary | null {
  const item = project?.binder.find((i) => i.kind === "folder" && i.rel === rel);
  if (!project || !item) return null;
  const documents = project.binder.filter((i) => i.kind === "note" && isWithinRel(i.rel, rel));
  const by = new Map<string, number>();
  for (const d of documents) by.set(d.status.trim(), (by.get(d.status.trim()) ?? 0) + 1);
  return {
    item,
    documents,
    words: documents.reduce((n, d) => n + d.words, 0),
    statuses: [...by.entries()]
      .map(([status, count]) => ({ status, documents: count }))
      .sort((a, b) => b.documents - a.documents || a.status.localeCompare(b.status)),
  };
}

/** What a field shows for several things at once. */
export const MIXED = "Mixed";

/** One value held by all of them, or the fact that they differ. */
export interface Shared {
  /** The value they all have; empty when they differ, or when none has one. */
  value: string;
  mixed: boolean;
}

export function shared(values: string[]): Shared {
  const distinct = new Set(values.map((v) => v.trim()));
  if (distinct.size > 1) return { value: "", mixed: true };
  return { value: [...distinct][0] ?? "", mixed: false };
}

/** One row of the list of what is selected. */
export interface SelectedRow {
  ref: Ref;
  kind: "note" | "thread" | "part" | "idea" | "link" | "frame";
  title: string;
  /** A quiet word beside it: a document's words, "Thread", "Part", "Story bible". */
  detail: string;
}

/** A row for something on a Whiteboard: what it is, since its words are the Whiteboard's. */
function onBoardRow(ref: Ref, kind: OnBoard): SelectedRow {
  const title = kind === "idea" ? "An idea" : kind === "link" ? "A link" : "A frame";
  return { ref, kind, title, detail: "Whiteboard" };
}

/** Several things selected, folded into what the Context panel can say and set at once. */
export interface Several {
  rows: SelectedRow[];
  /** The documents among them — the ones with a card — in the order they were selected. */
  documents: BinderItem[];
  words: number;
  status: Shared;
  type: Shared;
  /** Each of the Project's Threads: are all of the documents on it, some, or none. */
  threads: Array<{ name: string; on: "all" | "some" | "none" }>;
}

export function severalOf(project: Project | null, selection: Ref[]): Several {
  const rows: SelectedRow[] = [];
  const documents: BinderItem[] = [];
  for (const ref of selection) {
    const s = parseRef(ref);
    if (s?.kind === "note") {
      const item = project?.binder.find((i) => i.kind === "note" && i.path === s.path);
      if (item) documents.push(item);
      rows.push({
        ref,
        kind: "note",
        title: item?.name ?? noteTitle(s.path),
        // Not in the Binder: on the Desk that is a note of the story bible.
        detail: item ? plural(item.words, "word") : "Story bible",
      });
    } else if (s?.kind === "thread") {
      rows.push({ ref, kind: "thread", title: s.name, detail: "Thread" });
    } else if (s?.kind === "part") {
      const part = project?.binder.find((i) => i.kind === "folder" && i.rel === s.rel);
      rows.push({ ref, kind: "part", title: part?.name ?? s.rel, detail: "Part" });
    } else if (s?.kind === "idea" || s?.kind === "link" || s?.kind === "frame") {
      rows.push(onBoardRow(ref, s.kind));
    }
  }
  return {
    rows,
    documents,
    words: documents.reduce((n, d) => n + d.words, 0),
    status: shared(documents.map((d) => d.status)),
    type: shared(documents.map((d) => d.noteType)),
    threads: (project?.threads ?? []).map((name) => {
      const on = documents.filter((d) => d.threads.includes(name)).length;
      return {
        name,
        on: documents.length > 0 && on === documents.length ? "all" : on > 0 ? "some" : "none",
      };
    }),
  };
}

/** What the status bar says is selected. */
export function describeSelection(project: Project | null, selection: Ref[]): string {
  const subject = subjectOf(selection);
  if (subject.kind === "nothing") return "Nothing selected";
  if (subject.kind === "several") {
    const { documents, words, rows } = severalOf(project, subject.refs);
    return documents.length > 0
      ? `${figure(rows.length)} selected · ${plural(words, "word")}`
      : `${figure(rows.length)} selected`;
  }
  if (subject.kind === "note") {
    const item = project?.binder.find((i) => i.kind === "note" && i.path === subject.path);
    return item ? `${item.name} · ${plural(item.words, "word")}` : noteTitle(subject.path);
  }
  if (subject.kind === "thread") {
    const run = threadRun(project, subject.name);
    return run ? `${run.name} · ${plural(run.documents.length, "document")}` : subject.name;
  }
  if (subject.kind === "part") {
    const part = partSummary(project, subject.rel);
    return part ? `${part.item.name} · ${plural(part.words, "word")}` : subject.rel;
  }
  return onBoardRow("", subject.kind).title;
}
