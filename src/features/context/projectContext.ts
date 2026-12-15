import type { AppearanceRow, BinderItem, Project } from "@/ipc";

/**
 * What a note's Project knows about it (WP-5.11), worked out from data the screens already
 * fetch. The Corkboard, Threads and Appearances each show every note against one question;
 * these turn that round and answer every question about one note, which is what you want
 * while you are writing it.
 */

export interface Position {
  /** 1-based place among the Project's documents, in Binder order. */
  index: number;
  total: number;
  /** The top-level part it is in, or null for a document at the top level. */
  part: string | null;
  previous: BinderItem | null;
  next: BinderItem | null;
}

/** Where a document sits in the book, or null when `path` is not one of its documents. */
export function positionOf(project: Project, path: string): Position | null {
  const documents = project.binder.filter((i) => i.kind === "note");
  const at = documents.findIndex((d) => d.path === path);
  if (at === -1) return null;
  let part: string | null = null;
  for (const item of project.binder) {
    if (item.depth === 0) part = item.kind === "folder" ? item.name : null;
    if (item.path === path) break;
  }
  return {
    index: at + 1,
    total: documents.length,
    part,
    previous: documents[at - 1] ?? null,
    next: documents[at + 1] ?? null,
  };
}

/** True when `path` is one of the story bible's notes. */
export function isBibleNote(project: Project, path: string): boolean {
  return !!project.bible && path.startsWith(`${project.bible}/`);
}

export interface Mention {
  path: string;
  title: string;
  type: string;
  count: number;
}

/** The bible notes a document names, the most-named first. */
export function namedIn(rows: AppearanceRow[], document: string): Mention[] {
  return rows
    .map((r) => ({
      path: r.path,
      title: r.title,
      type: r.type,
      count: r.documents.find((d) => d.path === document)?.count ?? 0,
    }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

/** The documents that name a bible note, in Binder order, with how often. */
export function documentsNaming(project: Project, row: AppearanceRow | undefined): Mention[] {
  if (!row) return [];
  const count = new Map(row.documents.map((d) => [d.path, d.count]));
  return project.binder
    .filter((i) => i.kind === "note" && (count.get(i.path) ?? 0) > 0)
    .map((i) => ({ path: i.path, title: i.name, type: "", count: count.get(i.path) ?? 0 }));
}

/** Every value already used for `key` on the Project's cards, for offering as you type. */
export function valuesUsed(project: Project, key: "status" | "label"): string[] {
  const seen = new Set<string>();
  for (const item of project.binder) {
    const value = item[key].trim();
    if (value) seen.add(value);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}
