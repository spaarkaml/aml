/**
 * Appearances (WP-5.9): the story bible's notes against the manuscript's columns. Rust reads
 * the documents and counts the names; everything here is arranging those counts — into the
 * columns the Threads screen uses, into rows grouped by Type, and into the one line that says
 * where somebody has got to.
 */

/** A bible note and the documents that name it, as `project_appearances` returns it. */
export interface AppearanceSource {
  path: string;
  title: string;
  type: string;
  documents: Array<{ path: string; count: number }>;
}

/** A column of the manuscript: a part with its documents, or one document at the top level. */
export interface ManuscriptColumn {
  name: string;
  /** Folio-relative paths of the documents in it. */
  documents: string[];
}

export interface AppearanceLine {
  path: string;
  title: string;
  type: string;
  /** Mentions per column, in column order. */
  counts: number[];
  /** Columns it appears in. */
  present: number;
  total: number;
  /** Index of the last column it appears in, or null when it appears nowhere. */
  lastSeen: number | null;
}

export interface AppearanceGroup {
  type: string;
  lines: AppearanceLine[];
}

/** The Types a bible starts with lead, in this order; any others follow alphabetically. */
const ORDER = ["character", "place", "faction", "item"];

/** Counts per document folded into counts per column: a part is the sum of its documents. */
export function foldAppearances(
  sources: AppearanceSource[],
  columns: ManuscriptColumn[],
): AppearanceLine[] {
  const columnOf = new Map<string, number>();
  columns.forEach((c, i) => {
    for (const doc of c.documents) columnOf.set(doc, i);
  });
  return sources.map((s) => {
    const counts = columns.map(() => 0);
    for (const d of s.documents) {
      const i = columnOf.get(d.path);
      if (i !== undefined) counts[i] = (counts[i] ?? 0) + d.count;
    }
    let lastSeen: number | null = null;
    counts.forEach((n, i) => {
      if (n > 0) lastSeen = i;
    });
    return {
      path: s.path,
      title: s.title,
      type: s.type,
      counts,
      present: counts.filter((n) => n > 0).length,
      total: counts.reduce((a, b) => a + b, 0),
      lastSeen,
    };
  });
}

/** Rows under a heading per Type, the most-seen first within each. */
export function groupByType(lines: AppearanceLine[]): AppearanceGroup[] {
  const groups = new Map<string, AppearanceLine[]>();
  for (const line of lines) {
    const list = groups.get(line.type) ?? [];
    list.push(line);
    groups.set(line.type, list);
  }
  const rank = (type: string) => {
    const i = ORDER.indexOf(type);
    return i === -1 ? ORDER.length : i;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([type, list]) => ({
      type,
      lines: list.sort(
        (a, b) => b.present - a.present || b.total - a.total || a.title.localeCompare(b.title),
      ),
    }));
}

/**
 * Where somebody has got to, in a line. The last column matters more than the first: "not
 * seen since chapter nine" is the thing a writer needs told.
 */
export function summaryOf(line: AppearanceLine, columns: ManuscriptColumn[]): string {
  if (columns.length === 0) return "no documents yet";
  if (line.lastSeen === null) return "not in the manuscript yet";
  const where = columns[line.lastSeen]?.name ?? "";
  const tail = line.lastSeen === columns.length - 1 ? "to the end" : `last seen in ${where}`;
  return `in ${line.present} of ${columns.length} · ${tail}`;
}

/** How heavy a cell's dot is: light, medium or heavy against the busiest cell in its row. */
export function weightOf(count: number, most: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  if (most <= 1) return 3;
  const share = count / most;
  return share > 0.66 ? 3 : share > 0.33 ? 2 : 1;
}

/** A Type as a word: `character` is "Character". */
export function nameFor(type: string): string {
  return type ? type.charAt(0).toUpperCase() + type.slice(1).replace(/[-_]+/g, " ") : "Untyped";
}

/** A heading for a Type's rows: `character` is "Characters". */
export function headingFor(type: string): string {
  if (!type) return "Untyped";
  const name = nameFor(type);
  if (/(s|x|z|ch|sh)$/i.test(name)) return `${name}es`;
  if (/[^aeiou]y$/i.test(name)) return `${name.slice(0, -1)}ies`;
  return `${name}s`;
}
