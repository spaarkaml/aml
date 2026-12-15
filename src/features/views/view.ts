import type { NoteType } from "@/ipc";

/**
 * Views (WP-7.6): the parts of a saved query shown as a table that can be worked out without
 * asking anything — how a column is named, what a click on its header means, what a cell
 * reads as. Kept apart from the screen so they are tested as functions.
 */

/** Columns the index answers itself; everything else is a front-matter key. */
export const BUILT_IN = ["folder", "words", "modified", "tags"] as const;

const NAMES: Record<string, string> = {
  title: "Title",
  folder: "Folder",
  words: "Words",
  modified: "Modified",
  tags: "Tags",
};

/** A column's heading: `target_words` reads "Target words". */
export function columnLabel(key: string): string {
  const known = NAMES[key.toLowerCase()];
  if (known) return known;
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

export function isBuiltIn(key: string): boolean {
  return (BUILT_IN as readonly string[]).includes(key.toLowerCase());
}

/** Right-aligned, and summed under the table. */
export function isNumeric(key: string): boolean {
  return key.toLowerCase() === "words";
}

export interface Sort {
  key: string;
  descending: boolean;
}

/** `-words` is words, largest first; an empty sort is by title. */
export function sortOf(sort: string): Sort {
  const descending = sort.startsWith("-");
  return { key: (descending ? sort.slice(1) : sort) || "title", descending };
}

/**
 * What a click on a column's header asks for: that column ascending, then descending, then
 * ascending again. Two states rather than three — a table that is sorted by nothing is sorted
 * by title, which is a header you can click like any other.
 */
export function nextSort(sort: string, key: string): string {
  const current = sortOf(sort);
  if (current.key !== key) return key === "title" ? "" : key;
  if (current.descending) return key === "title" ? "" : key;
  return `-${key}`;
}

/** What a cell reads as. `modified` arrives as milliseconds so it can be shown in local time. */
export function cellText(key: string, values: string[]): string {
  if (key.toLowerCase() === "modified") {
    const ms = Number(values[0]);
    if (!Number.isFinite(ms) || ms <= 0) return "";
    return new Date(ms).toLocaleDateString("en-AU", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  if (key.toLowerCase() === "words") {
    const n = Number(values[0]);
    return Number.isFinite(n) ? n.toLocaleString("en-AU") : "";
  }
  if (key.toLowerCase() === "tags") return values.map((t) => `#${t}`).join(" ");
  return values.join(", ");
}

/**
 * A cell can be edited when it is a front-matter key holding at most one value. A list is
 * shown but not edited here: writing one line over the first item of three would leave the
 * other two behind.
 */
export function isEditable(key: string, values: string[]): boolean {
  return !isBuiltIn(key) && key.toLowerCase() !== "title" && values.length <= 1;
}

/**
 * The columns a new View starts with. A query that is exactly one `type:` gets that Type's own
 * fields — the keys its Template carries (WP-3.3) — because that is nearly always the table
 * being asked for; anything else starts with the title alone and *+ Column* offers the rest.
 */
export function defaultColumns(query: string, types: NoteType[]): string[] {
  const match = /^type:("?)([^\s"]+)\1$/i.exec(query.trim());
  if (!match) return [];
  const type = types.find((t) => t.id === match[2]?.toLowerCase());
  return (type?.fields ?? []).filter((f) => !["type", "title"].includes(f.toLowerCase()));
}

/** A name for a View made from a query: `type:character` is "Character". */
export function nameFor(query: string): string {
  const match = /^type:("?)([^\s"]+)\1$/i.exec(query.trim());
  if (match?.[2]) return columnLabel(match[2]);
  const q = query.trim();
  return q ? (q.length > 40 ? `${q.slice(0, 40)}…` : q) : "Untitled view";
}

export interface NewRow {
  /** The Type a new note of this View has, which is also the Template it is made from. */
  type: string;
  /** The folder it goes in: the View's own `path:` when it has one, else the top level. */
  dir: string;
}

/**
 * What adding a row to a View means. A View that asks for one Type can make a note of that
 * Type — the *Cast* can gain a character — and one that also names a folder puts it there.
 * `folders` is every folder in the Folio: a `<path>/<type>` folder is used when there is
 * one, which is how a story bible keeps its characters apart from its places. A View that
 * asks for no Type, or for two, has no one thing a new row could be, and offers none.
 */
export function newRowFor(query: string, folders: string[]): NewRow | null {
  const types = [...query.matchAll(/(?:^|\s)type:("?)([^\s"]+)\1/gi)].map((m) => m[2] ?? "");
  if (types.length !== 1 || !types[0] || /(?:^|\s)(or|-type:)/i.test(query)) return null;
  const type = types[0].toLowerCase();
  const path = /(?:^|\s)path:(?:"([^"]+)"|(\S+))/i.exec(query);
  const base = (path?.[1] ?? path?.[2] ?? "").replace(/\/+$/, "");
  if (!base) return { type, dir: "" };
  // `path:` matches anywhere in a note's path; only a real folder is somewhere to put one.
  if (!folders.includes(base)) return null;
  const typed = `${base}/${type}`;
  return { type, dir: folders.includes(typed) ? typed : base };
}
