/**
 * Loaded only when the app runs in a plain browser in dev (no Tauri runtime), i.e. for
 * Playwright e2e and quick UI work. Mocks every IPC command with an in-memory Folio.
 * Never imported in production; main.tsx guards it.
 */
import { mockIPC } from "@tauri-apps/api/mocks";
import type { FolioInfo, RecentFolio, TreeNode } from "@/ipc";
import { markdownToDoc } from "@/lib/markdown";
import { countWords } from "@/lib/wordcount";

const MOCK_ROOT = "/mock/Writing";

function node(
  name: string,
  path: string,
  kind: TreeNode["kind"],
  children: TreeNode[] = [],
): TreeNode {
  return {
    name,
    path,
    kind,
    mtime: 1_700_000_000_000,
    size: kind === "folder" ? 0 : 120,
    children,
  };
}

/**
 * Conflict copies the harness pretends Syncthing set aside. Empty unless a spec pushes one onto
 * `window.__amlMockConflicts`, so every other spec sees a Folio with nothing to resolve.
 */
type MockConflict = {
  conflict: {
    path: string;
    original: string;
    originalExists: boolean;
    kind: "note" | "settings" | "file";
    stamp: string;
    device: string;
    mtime: number;
    originalMtime: number;
  };
  originalText: string | null;
  copyText: string | null;
};
const conflicts: MockConflict[] = [];

/**
 * Snapshots by note path, newest first, and the notes this page load has already written — the
 * mock's stand-in for Rust's "first save of a sitting keeps what was on disk" (WP-4.1).
 */
type MockSnapshot = { id: string; taken: string; label: string | null; text: string };
const snapshots = new Map<string, MockSnapshot[]>();
const sittings = new Set<string>();

function mockTakeSnapshot(path: string, text: string, label: string | null): MockSnapshot {
  const list = snapshots.get(path) ?? [];
  let at = Math.floor(Date.now() / 1000) * 1000;
  const stamp = (ms: number) =>
    new Date(ms).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const nameOf = (ms: number) => `${stamp(ms)}${label ? `-${label}` : ""}.md`;
  while (list.some((s) => s.id === nameOf(at))) at += 1000;
  const snap = {
    id: nameOf(at),
    taken: `${new Date(at).toISOString().slice(0, 19)}Z`,
    label,
    text,
  };
  snapshots.set(
    path,
    [snap, ...list].sort((a, b) => b.taken.localeCompare(a.taken)),
  );
  return snap;
}

function mockSnapshotInfo(s: MockSnapshot) {
  return {
    id: s.id,
    taken: s.taken,
    label: s.label,
    words: mockWords(s.text),
    size: s.text.length,
  };
}

/** Assets the harness has been handed, so a diagram survives being inserted and reopened. */
const assets = new Map<string, string>();

function decodeBase64(data: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
}

const notes = new Map<string, { text: string; mtime: number }>([
  [
    "Thesis/chapters/03 Influence networks.md",
    {
      text: "---\ntype: chapter\nstatus: drafting\n---\n\n# Influence networks\n\nThe distinction between persuasion and manipulation is rarely visible from inside a single message. See [[04 Methods]] and [@rid2020, p. 41]. #thesis/ch3\n\n## Three properties\n\n- [ ] repetition without attribution\n- [x] collapse of the interval\n\n> [!note] Callout\n> Held verbatim.\n",
      mtime: 1_700_000_000_000,
    },
  ],
  ["Inbox.md", { text: "Quick thoughts.\n", mtime: 1_700_000_000_000 }],
  [
    "The Salt Road/part one/01 Arrival.md",
    {
      text: "---\nsynopsis: She reaches the salt flats at dusk.\nstatus: drafting\nlabel: Scene\n---\n\n# Arrival\n\nThe flats went on past where the light gave out, and she walked into them anyway.\n",
      mtime: 1_700_000_000_000,
    },
  ],
  [
    "The Salt Road/part one/02 The road.md",
    {
      text: "---\nstatus: drafting\n---\n\n# The road\n\nThree days east, and the water ran out on the second.\n",
      mtime: 1_700_000_000_000,
    },
  ],
  [
    "The Salt Road/part two/03 Salt.md",
    {
      text: "---\nstatus: revised\nlabel: Scene\n---\n\n# Salt\n\nWhat the lake left behind was worth more than the crossing cost.\n",
      mtime: 1_700_000_000_000,
    },
  ],
  [
    "journal/2026-09-09.md",
    {
      text: "# Tuesday\n\nReworked the interviews section of 04 Methods; the methodology needs a table. #thesis #journal\n",
      mtime: 1_700_000_000_000,
    },
  ],
  [
    "Thesis/chapters/04 Methods.md",
    {
      text: "---\naliases: [methodology, interviews]\n---\n\n# Methods\n\n## Interview protocol\n\nText.\n",
      mtime: 1_700_000_000_000,
    },
  ],
]);

/* ---- links (WP-2.2): a small mirror of Rust's resolution and rename rules ---- */
function mockParentDir(p: string): string {
  const i = p.lastIndexOf("/");
  return i === -1 ? "" : p.slice(0, i);
}
function mockStem(p: string): string {
  return (p.split("/").pop() ?? p).replace(/\.md$/i, "").toLowerCase();
}
function mockNormalise(dir: string, target: string): string {
  const parts = dir ? dir.split("/") : [];
  for (const seg of target.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}
function mockRelative(fromDir: string, toPath: string): string {
  const a = fromDir ? fromDir.split("/") : [];
  const b = toPath.split("/");
  let common = 0;
  while (common < a.length && a[common] === b[common]) common++;
  return [...a.slice(common).map(() => ".."), ...b.slice(common)].join("/");
}
function mockResolve(from: string, target: string, kind: string): string | null {
  const paths = [...notes.keys()];
  if (kind === "md") {
    const p = mockNormalise(mockParentDir(from), target).toLowerCase();
    return paths.find((x) => x.toLowerCase() === p) ?? null;
  }
  const bare = target.replace(/\.md$/i, "");
  if (bare.includes("/")) {
    const want = `${bare}.md`.toLowerCase();
    return (
      paths.find((x) => x.toLowerCase() === want || x.toLowerCase().endsWith(`/${want}`)) ?? null
    );
  }
  const same = paths.filter((x) => mockStem(x) === bare.toLowerCase());
  same.sort((x, y) => x.length - y.length);
  return same.find((x) => mockParentDir(x) === mockParentDir(from)) ?? same[0] ?? null;
}
function mockRenamePreview(from: string, to: string) {
  const moved = new Map<string, string>();
  if (notes.has(from)) moved.set(from, to);
  else
    for (const p of notes.keys())
      if (p.startsWith(`${from}/`)) moved.set(p, to + p.slice(from.length));
  const out: Array<{
    path: string;
    newPath: string;
    edits: Array<{ line: number; before: string; after: string }>;
  }> = [];
  let links = 0;
  for (const [path, n] of notes) {
    const edits: Array<{ line: number; before: string; after: string }> = [];
    n.text.split("\n").forEach((before, i) => {
      let after = before.replace(
        /\[\[([^\]|#]+)((?:#[^\]|]*)?(?:\|[^\]]*)?)\]\]/g,
        (m, t: string, rest: string) => {
          const dest = moved.get(mockResolve(path, t.trim(), "wiki") ?? "");
          if (!dest) return m;
          links++;
          const stem = (dest.split("/").pop() ?? dest).replace(/\.md$/i, "");
          return `[[${t.includes("/") ? dest.replace(/\.md$/i, "") : stem}${rest}]]`;
        },
      );
      after = after.replace(/\]\(([^)\s]+\.md)((?:#[^)]*)?)\)/g, (m, t: string, rest: string) => {
        const dest = moved.get(mockResolve(path, decodeURIComponent(t), "md") ?? "");
        if (!dest) return m;
        links++;
        return `](${mockRelative(mockParentDir(moved.get(path) ?? path), dest).replace(/ /g, "%20")}${rest})`;
      });
      if (after !== before) edits.push({ line: i + 1, before, after });
    });
    if (edits.length) out.push({ path, newPath: moved.get(path) ?? path, edits });
  }
  return { from, to, notes: out, links };
}

/* ---- search (WP-2.5): a reduced mirror of the Rust query language. Words,
   phrases, /regex/, `-` exclusions and field terms are modelled and ANDed;
   OR and parentheses are not — the real evaluator is the one under test. */
interface MockTerm {
  negated: boolean;
  field: string | null;
  kind: "word" | "phrase" | "regex";
  value: string;
}

const TERM_RE =
  /(-?)(?:([A-Za-z_][A-Za-z0-9_]{0,23}):(?!\/\/))?(?:"([^"]*)"|\/((?:\\.|[^/])+)\/[A-Za-z]*|([^\s"]+))/g;

function mockTerms(q: string): MockTerm[] {
  const out: MockTerm[] = [];
  for (const m of q.matchAll(TERM_RE)) {
    const negated = m[1] === "-";
    const field = m[2] ?? null;
    if (m[3] !== undefined) out.push({ negated, field, kind: "phrase", value: m[3] });
    else if (m[4] !== undefined) out.push({ negated, field, kind: "regex", value: m[4] });
    else {
      const word = (m[5] ?? "").replace(/^\(+|\)+$/g, "");
      if (!word || (!field && /^(or|and)$/i.test(word))) continue;
      out.push({ negated, field, kind: "word", value: word });
    }
  }
  return out.filter((t) => t.field !== null || t.value !== "");
}

function mockTermRegex(t: MockTerm): RegExp | null {
  const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    if (t.kind === "regex") return new RegExp(t.value, "gu");
    if (t.kind === "phrase") return new RegExp(esc(t.value), "giu");
    // Words match at word starts, and the whole word is highlighted.
    return new RegExp(`(?<![\\p{L}\\p{N}])${esc(t.value)}[\\p{L}\\p{N}]*`, "giu");
  } catch {
    return null;
  }
}

function mockTitle(path: string, text: string): string {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  const title = /^title:\s*(.+)$/m
    .exec(fm)?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, "");
  return title || (path.split("/").pop() ?? path).replace(/\.md$/i, "");
}

function mockProps(text: string): Array<[string, string]> {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  const out: Array<[string, string]> = [];
  for (const line of fm.split("\n")) {
    const m = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (m?.[1] && m[2]) out.push([m[1].toLowerCase(), m[2].trim().toLowerCase()]);
  }
  return out;
}

function mockTagsOf(text: string): string[] {
  const tags = new Set<string>();
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  for (const t of /^tags:\s*\[(.*)\]$/m.exec(fm)?.[1]?.split(",") ?? [])
    if (t.trim()) tags.add(t.trim().toLowerCase());
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu))
    if (m[1] && !/^\d+$/.test(m[1])) tags.add(m[1].replace(/\/+$/, "").toLowerCase());
  return [...tags];
}

function mockTermMatches(t: MockTerm, path: string, title: string, text: string): boolean {
  if (t.field === null) {
    const re = mockTermRegex(t);
    return re ? re.test(text) || re.test(title) : false;
  }
  const v = t.value.toLowerCase();
  switch (t.field) {
    case "path":
      return path.toLowerCase().includes(v);
    case "file":
      return (path.split("/").pop() ?? path).toLowerCase().includes(v);
    case "title":
      return title.toLowerCase().includes(v);
    case "tag": {
      const want = v.replace(/^#/, "").replace(/^\/|\/$/g, "");
      return mockTagsOf(text).some((x) => x === want || x.startsWith(`${want}/`));
    }
    case "has":
      if (v === "image") return text.includes("![");
      if (v === "link") return text.includes("[[") || text.includes("](");
      if (v === "task") return text.includes("- [ ]") || text.includes("- [x]");
      if (v === "code") return text.includes("```") || text.includes("~~~");
      if (v === "table") return text.split("\n").some((l) => l.trimStart().startsWith("|"));
      return false;
    case "bounding":
      return boundings.some((b) => b.name.toLowerCase() === v && b.notes.includes(path));
    default:
      return mockProps(text).some(
        ([k, pv]) => k === t.field && (pv === v || (v === "" && pv !== "")),
      );
  }
}

function mockSearchQuery(query: string, limit: number) {
  const terms = mockTerms(query);
  for (const t of terms)
    if (t.kind === "regex" && !mockTermRegex(t))
      return { results: [], total: 0, error: `bad regex: ${t.value}` };
  if (terms.length === 0) return { results: [], total: 0, error: null };
  const highlight = terms.filter((t) => !t.negated && t.field === null);
  const results: Array<{
    path: string;
    title: string;
    matches: number;
    snippets: Array<{ line: number; text: string; section: string | null }>;
  }> = [];
  for (const [path, n] of notes) {
    const title = mockTitle(path, n.text);
    if (!terms.every((t) => mockTermMatches(t, path, title, n.text) !== t.negated)) continue;
    let matches = 0;
    let section: string | null = null;
    let fence: string | null = null;
    const snippets: Array<{ line: number; text: string; section: string | null }> = [];
    n.text.split("\n").forEach((line, i) => {
      const t = line.trimStart();
      if (fence) {
        if (t.startsWith(fence)) fence = null;
      } else if (t.startsWith("```")) fence = "```";
      else if (t.startsWith("~~~")) fence = "~~~";
      else {
        const h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(t);
        if (h?.[2]) section = h[2];
      }
      if (highlight.length === 0) {
        // A field-only query still shows where the note begins.
        if (snippets.length === 0 && t && !t.startsWith("---"))
          snippets.push({ line: i + 1, text: line.trim(), section });
        return;
      }
      const spans: Array<[number, number]> = [];
      for (const term of highlight) {
        const re = mockTermRegex(term);
        if (!re) continue;
        for (const m of line.matchAll(re)) if (m[0]) spans.push([m.index, m.index + m[0].length]);
      }
      if (spans.length === 0) return;
      matches += spans.length;
      if (snippets.length >= 3) return;
      spans.sort((a, b) => a[0] - b[0]);
      let out = "";
      let at = 0;
      for (const [from, to] of spans) {
        if (from < at) continue;
        out += `${line.slice(at, from)}«${line.slice(from, to)}»`;
        at = to;
      }
      snippets.push({ line: i + 1, text: `${out}${line.slice(at)}`.trim(), section });
    });
    results.push({ path, title, matches, snippets });
  }
  results.sort((a, b) => b.matches - a.matches || a.path.localeCompare(b.path));
  return { results: results.slice(0, limit), total: results.length, error: null };
}

/* ---- templates and Daily notes (WP-2.7): mirrors src-tauri/src/templates.rs ---- */
const templates = new Map<string, string>([
  [
    "daily",
    "---\ntype: daily\n---\n\n# {{date:dddd D MMMM YYYY}}\n\n## Today\n\nYesterday: [[{{yesterday}}]]\n",
  ],
  ["Scene", "---\ntype: scene\n---\n\n# {{title}}\n\nWritten {{date}}.\n"],
  // Declares two properties beyond `type`, which is what makes them a chapter's own fields.
  ["Chapter", "---\ntype: chapter\nstatus: drafting\npov:\n---\n\n# {{title}}\n"],
]);

/* ---------------- Views (WP-7.6) ----------------
   Kept in localStorage rather than a module variable, because the real commands write files
   in `.aml/views/` and a View has to outlive a reload for the tests to say anything. */
const VIEWS_KEY = "aml.mock.views";

interface MockView {
  id: string;
  name: string;
  query: string;
  sort: string;
  columns: string[];
}

function mockViews(): MockView[] {
  try {
    const list = JSON.parse(localStorage.getItem(VIEWS_KEY) ?? "[]") as MockView[];
    return list.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  } catch {
    return [];
  }
}

/** Front matter as the index holds it: every key with each of its values, as written. */
function mockPropValues(text: string): Map<string, string[]> {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  const unquote = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, "$2");
  const out = new Map<string, string[]>();
  let open: string | null = null;
  for (const line of fm.split("\n")) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && open) {
      if (item[1]?.trim()) out.get(open)?.push(unquote(item[1]));
      continue;
    }
    const m = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (!m?.[1]) continue;
    const key = m[1].toLowerCase();
    const raw = (m[2] ?? "").trim();
    open = key;
    const flow = /^\[(.*)\]$/.exec(raw);
    out.set(
      key,
      flow ? (flow[1] ?? "").split(",").map(unquote).filter(Boolean) : raw ? [unquote(raw)] : [],
    );
  }
  return out;
}

function mockViewRows(query: string, columns: string[], sort: string) {
  const found = mockSearchQuery(query, Number.MAX_SAFE_INTEGER);
  if (found.error) return { rows: [], keys: [], total: 0, error: found.error };
  const counts = new Map<string, number>();
  const rows = found.results.map((r) => {
    const note = notes.get(r.path);
    const text = note?.text ?? "";
    const props = mockPropValues(text);
    for (const key of props.keys())
      if (key !== "title" && (props.get(key)?.length ?? 0) > 0)
        counts.set(key, (counts.get(key) ?? 0) + 1);
    const cells = columns.map((column) => {
      switch (column.toLowerCase()) {
        case "folder":
          return [mockParentDir(r.path)];
        case "words":
          return [String(mockWords(text))];
        case "modified":
          return [String(note?.mtime ?? 0)];
        case "tags":
          return mockTagsOf(text).sort();
        default:
          return props.get(column.toLowerCase()) ?? [];
      }
    });
    return { path: r.path, title: r.title, cells };
  });
  const descending = sort.startsWith("-");
  const key = (descending ? sort.slice(1) : sort).toLowerCase();
  const at = columns.findIndex((c) => c.toLowerCase() === key);
  const byTitle = (a: { title: string }, b: { title: string }) =>
    a.title.toLowerCase().localeCompare(b.title.toLowerCase());
  rows.sort((a, b) => {
    if (at === -1) return descending ? byTitle(b, a) : byTitle(a, b);
    const [x, y] = [(a.cells[at] ?? []).join(", "), (b.cells[at] ?? []).join(", ")];
    // An empty cell goes last whichever way the column runs, as it does in Rust.
    if (!x || !y) return x === y ? byTitle(a, b) : x ? -1 : 1;
    const [nx, ny] = [Number(x), Number(y)];
    const order =
      Number.isFinite(nx) && Number.isFinite(ny)
        ? nx - ny
        : x.toLowerCase().localeCompare(y.toLowerCase());
    return (descending ? -order : order) || byTitle(a, b);
  });
  const keys = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);
  return { rows: rows.slice(0, 2000), keys, total: found.total, error: null };
}

/* ---- note types (WP-3.3): mirrors src-tauri/src/note_types.rs ---- */
const TYPES_KEY = "aml.mock.types";
const TYPE_PALETTE = ["#006078", "#e37c78", "#82bac4", "#7a5c9e", "#4c8b5a", "#c08a2e"];

function typeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

function typeName(id: string): string {
  return id
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function typeColour(id: string): string {
  let hash = 0;
  for (const b of new TextEncoder().encode(id)) hash = (Math.imul(hash, 31) + b) >>> 0;
  return TYPE_PALETTE[hash % TYPE_PALETTE.length] as string;
}

interface MockSavedType {
  name?: string;
  colour?: string;
  icon?: string;
}

function savedTypes(): Record<string, MockSavedType> {
  try {
    const raw = localStorage.getItem(TYPES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Front-matter keys of a template, in order, without `type` — the type's own fields. */
function templateFields(text: string): string[] {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  return fm
    .split("\n")
    .filter((l) => l && !/^\s/.test(l))
    .map((l) => l.split(":")[0]?.trim() ?? "")
    .filter((k) => k && k !== "type");
}

function mockTypesByNote(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, n] of notes) {
    const fm = /^---\n([\s\S]*?)\n---/.exec(n.text)?.[1] ?? "";
    const id = typeSlug(/^type:\s*(.+)$/m.exec(fm)?.[1]?.replace(/["']/g, "") ?? "");
    if (id) out[path] = id;
  }
  return out;
}

function mockTypes() {
  const saved = savedTypes();
  const counts: Record<string, number> = {};
  for (const id of Object.values(mockTypesByNote())) counts[id] = (counts[id] ?? 0) + 1;

  const ids = new Set<string>(Object.keys(saved));
  for (const text of templates.values()) {
    const id = typeSlug(/^type:\s*(.+)$/m.exec(text)?.[1] ?? "");
    if (id) ids.add(id);
  }
  for (const id of Object.keys(counts)) ids.add(id);

  return [...ids]
    .map((id) => {
      const s = saved[id];
      const entry = [...templates.entries()].find(
        ([, text]) => typeSlug(/^type:\s*(.+)$/m.exec(text)?.[1] ?? "") === id,
      );
      return {
        id,
        name: s?.name ?? typeName(id),
        colour: s?.colour ?? typeColour(id),
        icon: s?.icon ?? "",
        template: entry?.[0] ?? null,
        fields: entry ? templateFields(entry[1]) : [],
        notes: counts[id] ?? 0,
        custom: s !== undefined,
      };
    })
    .sort((a, b) => b.notes - a.notes || a.name.localeCompare(b.name));
}

const MOCK_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MOCK_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function mockDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}
function mockIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function mockShift(iso: string, n: number): string {
  const d = mockDate(iso);
  d.setDate(d.getDate() + n);
  return mockIso(d);
}
function mockFormat(iso: string, fmt: string): string {
  const d = mockDate(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  const tokens: Array<[string, () => string]> = [
    ["YYYY", () => String(d.getFullYear())],
    ["YY", () => pad(d.getFullYear() % 100)],
    ["MMMM", () => MOCK_MONTHS[d.getMonth()] ?? ""],
    ["MMM", () => (MOCK_MONTHS[d.getMonth() ?? 0] ?? "").slice(0, 3)],
    ["MM", () => pad(d.getMonth() + 1)],
    ["M", () => String(d.getMonth() + 1)],
    ["dddd", () => MOCK_WEEKDAYS[d.getDay()] ?? ""],
    ["ddd", () => (MOCK_WEEKDAYS[d.getDay()] ?? "").slice(0, 3)],
    ["DD", () => pad(d.getDate())],
    ["D", () => String(d.getDate())],
  ];
  let out = "";
  let rest = fmt;
  outer: while (rest) {
    for (const [token, f] of tokens) {
      if (rest.startsWith(token)) {
        out += f();
        rest = rest.slice(token.length);
        continue outer;
      }
    }
    out += rest[0];
    rest = rest.slice(1);
  }
  return out;
}

/** Unknown placeholders are left verbatim, exactly as Rust leaves them. */
function mockRender(text: string, vars: { title: string; date: string; time: string }): string {
  return text.replace(/\{\{([^}]*)\}\}/g, (whole, body: string) => {
    const [rawName, ...rest] = body.split(":");
    const name = (rawName ?? "").trim();
    const fmt = rest.length > 0 ? rest.join(":").trim() : null;
    const shifted = (n: number) => mockShift(vars.date, n);
    if (name === "title" && !fmt) return vars.title;
    if (name === "time" && !fmt) return vars.time;
    if (name === "date") return fmt ? mockFormat(vars.date, fmt) : vars.date;
    if (name === "yesterday") return fmt ? mockFormat(shifted(-1), fmt) : shifted(-1);
    if (name === "tomorrow") return fmt ? mockFormat(shifted(1), fmt) : shifted(1);
    return whole;
  });
}

const DAILY_RE = /(?:^|\/)(\d{4}-\d{2}-\d{2})\.md$/;

function mockDailyDates(): string[] {
  const dir = `${mockDailyFolder()}/`;
  const out = new Set<string>();
  for (const path of notes.keys()) {
    const m = path.startsWith(dir) ? DAILY_RE.exec(path) : null;
    if (m?.[1]) out.add(m[1]);
  }
  return [...out].sort().reverse();
}

/* ---- preferences (WP-3.10): the other half of .aml/config.yaml ---- */
const PREFS_KEY = "aml.mock.preferences";
const DEFAULT_DAILY_FOLDER = "journal";

/** Mirrors `templates::daily_folder`: tidied, or refused for anything that leaves the Folio. */
function mockCleanFolder(value: string | null): string | null {
  const cleaned = (value ?? "")
    .replace(/\\/g, "/")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!cleaned || cleaned.split("/").some((p) => !p || p === "." || p === "..")) return null;
  return cleaned;
}

interface MockPreferences {
  dailyFolder: string | null;
  dailyGoal: number | null;
  snapshotKeepAllDays: number | null;
  snapshotKeepDailyDays: number | null;
}

const EMPTY_PREFS: MockPreferences = {
  dailyFolder: null,
  dailyGoal: null,
  snapshotKeepAllDays: null,
  snapshotKeepDailyDays: null,
};

function mockPreferences(): MockPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...EMPTY_PREFS, ...JSON.parse(raw) } : { ...EMPTY_PREFS };
  } catch {
    return { ...EMPTY_PREFS };
  }
}

function mockDailyFolder(): string {
  return mockCleanFolder(mockPreferences().dailyFolder) ?? DEFAULT_DAILY_FOLDER;
}

/** The mock tree is nested, so a note in a new year folder needs that folder first. */
function ensureFolder(path: string): void {
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    if (dir && !findNode(state.tree, dir)) insertNode(node(parts[i - 1] ?? dir, dir, "folder"));
  }
}

/* ---- Boundings and Projects (WP-2.8): the shape of src-tauri/src/boundings.rs ---- */
interface MockBounding {
  id: string;
  name: string;
  colour: string;
  icon: string;
  notes: string[];
}

const BOUNDING_PALETTE = ["#006078", "#e37c78", "#82bac4", "#7a5c9e", "#4c8b5a", "#c08a2e"];

const boundings: MockBounding[] = [
  {
    id: "academic",
    name: "Academic",
    colour: "#006078",
    icon: "🎓",
    notes: ["Thesis/chapters/03 Influence networks.md", "Thesis/chapters/04 Methods.md"],
  },
];

function mockSlug(name: string, taken: string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "bounding";
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
}

function mockBounding(id: string): MockBounding {
  const b = boundings.find((x) => x.id === id);
  if (!b) throw { kind: "notFound", detail: id };
  return b;
}

/** Mocks must mirror the real commands' reference semantics: hand back copies. */
function boundingsCopy(): MockBounding[] {
  return boundings.map((b) => ({ ...b, notes: [...b.notes] }));
}

function mockRemapBoundings(from: string, to: string): void {
  for (const b of boundings)
    b.notes = b.notes.map((n) =>
      n === from ? to : n.startsWith(`${from}/`) ? to + n.slice(from.length) : n,
    );
}

/* ---- appearance (WP-3.2): stands in for .aml/config.yaml ----
   Kept in localStorage rather than a module variable, because the real command writes a file
   in the Folio: settings have to still be there after a reload. */
const APPEARANCE_KEY = "aml.mock.config";

interface MockAppearance {
  mode: string | null;
  uiFont: string | null;
  editorFont: string | null;
  measure: number | null;
  leading: number | null;
  paragraphSpacing: number | null;
  paper: Record<string, string>;
  ink: Record<string, string>;
}

const EMPTY_APPEARANCE: MockAppearance = {
  mode: null,
  uiFont: null,
  editorFont: null,
  measure: null,
  leading: null,
  paragraphSpacing: null,
  paper: {},
  ink: {},
};

function readAppearance(): MockAppearance {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    return raw ? { ...EMPTY_APPEARANCE, ...JSON.parse(raw) } : { ...EMPTY_APPEARANCE };
  } catch {
    return { ...EMPTY_APPEARANCE };
  }
}

/* ---- Projects (WP-5.1–5.3, 5.8, 5.10): the shape of src-tauri/src/project.rs ---- */

interface MockManifest {
  title: string;
  target: number | null;
  deadline: string | null;
  binder: string[];
  exclude: string[];
  /** The order of the plot threads' lanes (WP-5.10). */
  threads: string[];
  /** The Project-relative story bible folder, once the Project has one (WP-5.9). */
  bible: string | null;
}

const manifests = new Map<string, MockManifest>([
  [
    "The Salt Road",
    {
      title: "The Salt Road",
      target: 90_000,
      deadline: null,
      binder: [],
      exclude: [],
      threads: [],
      bible: null,
    },
  ],
]);

/**
 * A note's words, by the one rule (WP-5.13): the index counts in Rust what `lib/wordcount.ts`
 * counts here, and `wordcount.cases.json` holds the two to the same answers — so the mock
 * uses the editor's counter itself rather than a third copy of the rule.
 */
function mockWords(text: string): number {
  return countWords(markdownToDoc(text));
}

function mockFm(text: string, key: string): string {
  const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1];
  if (!front) return "";
  const line = front.split("\n").find((l) => !/^\s/.test(l) && l.split(":")[0]?.trim() === key);
  const raw = line?.slice(line.indexOf(":") + 1).trim() ?? "";
  return raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2
    ? raw.slice(1, -1).replace(/\\"/g, '"')
    : raw;
}

/** Mirrors front_matter::set_keys: one line changes, everything else is left alone. */
function mockSetFm(text: string, pairs: Array<[string, string]>): string {
  const has = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const lines = has?.[1] ? (has[1] as string).split("\n") : [];
  const body = has ? text.slice(has[0].length) : text;
  for (const [key, raw] of pairs) {
    const value = raw.trim();
    const at = lines.findIndex((l) => !/^\s/.test(l) && l.split(":")[0]?.trim() === key);
    const quoted = /[:#]|^["'[{\-*&!|>%@`]|^(true|false|null|yes|no|on|off)$/i.test(value)
      ? `"${value.replace(/"/g, '\\"')}"`
      : value;
    if (at === -1 && value) lines.push(`${key}: ${quoted}`);
    else if (at !== -1 && value) lines[at] = `${key}: ${quoted}`;
    else if (at !== -1) lines.splice(at, 1);
  }
  return lines.length === 0 ? body : `---\n${lines.join("\n")}\n---\n${body}`;
}

function mockUnquote(raw: string): string {
  const t = raw.trim();
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) {
    return t.slice(1, -1).replace(/''/g, "'");
  }
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1).replace(/\\(.)/g, "$1");
  }
  return t;
}

/** The lines of a top-level key: its own, and the block list under it if it has one. */
function mockFmSpan(lines: string[], key: string): [number, number] | null {
  const at = lines.findIndex((l) => !/^\s/.test(l) && l.split(":")[0]?.trim() === key);
  if (at === -1) return null;
  const bare = (lines[at] as string).slice((lines[at] as string).indexOf(":") + 1).trim() === "";
  let end = at + 1;
  while (
    end < lines.length &&
    (/^\s/.test(lines[end] as string) || (bare && /^-( |$)/.test(lines[end] as string)))
  ) {
    end += 1;
  }
  return [at, end];
}

/** Mirrors front_matter::get_list: a flow list, a block list, or one value. */
function mockFmList(text: string, key: string): string[] {
  const lines = /^---\n([\s\S]*?)\n---/.exec(text)?.[1]?.split("\n") ?? [];
  const span = mockFmSpan(lines, key);
  if (!span) return [];
  const line = lines[span[0]] as string;
  const value = line.slice(line.indexOf(":") + 1).trim();
  let items: string[];
  if (value === "") {
    items = lines
      .slice(span[0] + 1, span[1])
      .map((l) => l.trim())
      .filter((l) => l.startsWith("- "))
      .map((l) => l.slice(2));
  } else if (value.startsWith("[") && value.endsWith("]")) {
    // A comma inside quotes belongs to its item.
    items = value.slice(1, -1).match(/\s*(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+)/g) ?? [];
  } else {
    items = [value];
  }
  return items.map(mockUnquote).filter(Boolean);
}

/** Mirrors front_matter::set_list: `key: [a, b]`, or one item per line when one has a comma. */
function mockSetFmList(text: string, key: string, values: string[]): string {
  const has = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const lines = has?.[1] ? (has[1] as string).split("\n") : [];
  const body = has ? text.slice(has[0].length) : text;
  const quote = (v: string) => {
    const plain =
      !/[:#,[\]{}]|^["'\-*&!|>%@`]|^(true|false|null|yes|no|on|off|~)$/i.test(v) && v !== "";
    if (plain) return v;
    return v.includes("'") ? `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : `'${v}'`;
  };
  const items = values.map((v) => v.trim()).filter(Boolean);
  const written = items.some((v) => v.includes(","))
    ? [`${key}:`, ...items.map((v) => `  - ${quote(v)}`)]
    : items.length > 0
      ? [`${key}: [${items.map(quote).join(", ")}]`]
      : [];
  const span = mockFmSpan(lines, key);
  if (span) lines.splice(span[0], span[1] - span[0], ...written);
  else lines.push(...written);
  return lines.length === 0 ? body : `---\n${lines.join("\n")}\n---\n${body}`;
}

/** Thread names as project.rs keeps them: trimmed, none empty, each once. */
function mockTidyThreads(threads: unknown): string[] {
  const out: string[] = [];
  for (const raw of Array.isArray(threads) ? threads : []) {
    const thread = String(raw).trim();
    if (thread && !out.includes(thread)) out.push(thread);
  }
  return out;
}

function mockBinder(project: string) {
  const m = manifests.get(project);
  if (!m) throw { kind: "notFound", detail: project };
  const order = new Map(m.binder.map((rel, i) => [rel, i]));
  const relOf = (p: string) => p.slice(project.length + 1);
  const out: Array<Record<string, unknown>> = [];
  const walk = (children: TreeNode[], depth: number, excluded: boolean) => {
    // The story bible is about the book, not in it: its folder is not part of the Binder.
    const kept = [...children].filter(
      (c) =>
        c.kind !== "file" &&
        !(c.kind === "folder" && relOf(c.path) === m.bible) &&
        !(c.kind === "folder" && relOf(c.path).toLowerCase() === "whiteboards"),
    );
    kept.sort((a, b) => {
      const ia = order.get(relOf(a.path)) ?? Number.MAX_SAFE_INTEGER;
      const ib = order.get(relOf(b.path)) ?? Number.MAX_SAFE_INTEGER;
      if (ia !== ib) return ia - ib;
      if ((a.kind === "folder") !== (b.kind === "folder")) return a.kind === "folder" ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const c of kept) {
      const rel = relOf(c.path);
      const include = !excluded && !m.exclude.includes(rel);
      const text = notes.get(c.path)?.text ?? "";
      out.push({
        path: c.path,
        rel,
        name: c.kind === "note" ? c.name.replace(/\.md$/i, "") : c.name,
        kind: c.kind,
        depth,
        include,
        words: c.kind === "note" ? mockWords(text) : 0,
        synopsis: mockFm(text, "synopsis"),
        label: mockFm(text, "label"),
        status: mockFm(text, "status"),
        // Held lower-cased, as the index keeps a Type.
        noteType: c.kind === "note" ? mockFm(text, "type").toLowerCase() : "",
        threads: c.kind === "note" ? mockTidyThreads(mockFmList(text, "threads")) : [],
      });
      if (c.kind === "folder") walk(c.children, depth + 1, !include);
    }
  };
  walk(findNode(state.tree, project)?.children ?? [], 0, false);
  return out;
}

function mockProject(path: string) {
  const m = manifests.get(path);
  if (!m) throw { kind: "notFound", detail: path };
  const binder = mockBinder(path);
  // The manifest's lanes, then the threads documents are on that it has never listed.
  const unlisted = [...new Set(binder.flatMap((i) => i.threads as string[]))]
    .filter((t) => !m.threads.includes(t))
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  return {
    path,
    name: path.split("/").pop() ?? path,
    title: m.title,
    target: m.target,
    deadline: m.deadline,
    binder,
    threads: [...m.threads, ...unlisted],
    bible: m.bible ? `${path}/${m.bible}` : null,
  };
}

/* ---- the story bible (WP-5.9): mirrors src-tauri/src/bible.rs ---- */
const BIBLE_TEMPLATES: Array<[string, string, string]> = [
  [
    "character",
    "Cast",
    "---\ntype: character\naliases: []\nrole:\nwants:\nobstacle:\narc:\n---\n\n# {{title}}\n",
  ],
  ["place", "Places", "---\ntype: place\naliases: []\nkind:\nregion:\n---\n\n# {{title}}\n"],
  ["faction", "Factions", "---\ntype: faction\naliases: []\nkind:\nleader:\n---\n\n# {{title}}\n"],
  ["item", "Items", "---\ntype: item\naliases: []\nowner:\nsignificance:\n---\n\n# {{title}}\n"],
];

function mockBibleCreate(project: string) {
  const m = manifests.get(project);
  if (!m) throw { kind: "notFound", detail: project };
  m.bible ??= "bible";
  const bible = `${project}/${m.bible}`;
  ensureFolder(bible);
  const views = mockViews();
  for (const [id, name, text] of BIBLE_TEMPLATES) {
    if (!templates.has(id)) templates.set(id, text);
    const query = `type:${id} path:"${bible}"`;
    if (views.some((v) => v.query === query)) continue;
    views.push({
      id: mockSlug(
        name,
        views.map((v) => v.id),
      ),
      name,
      query,
      sort: "",
      columns: templateFields(templates.get(id) ?? ""),
    });
  }
  localStorage.setItem(VIEWS_KEY, JSON.stringify(views));
  return mockProject(project);
}

/** How often each name is said in `text`: whole words, in the case they are written in. */
function mockMentions(text: string, names: string[]): number {
  const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);
  const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sorted = [...new Set(names)]
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  if (sorted.length === 0) return 0;
  let count = 0;
  for (const m of text.matchAll(new RegExp(sorted.map(esc).join("|"), "gu"))) {
    const at = m.index ?? 0;
    const hit = m[0];
    const open = !(isWord(hit[0]) && isWord(text[at - 1]));
    const shut = !(isWord(hit[hit.length - 1]) && isWord(text[at + hit.length]));
    if (open && shut) count += 1;
  }
  return count;
}

function mockAppearances(project: string) {
  const bible = mockProject(project).bible;
  if (!bible) return { rows: [] };
  const documents = mockBinder(project).filter((i) => i.kind === "note");
  const rows = [...notes.entries()]
    .filter(([path]) => path.startsWith(`${bible}/`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, n]) => {
      const props = mockPropValues(n.text);
      const title = mockTitle(path, n.text);
      const names = [title, mockStem(path), ...(props.get("aliases") ?? [])];
      return {
        path,
        title,
        type: (props.get("type")?.[0] ?? "").toLowerCase(),
        documents: documents
          .map((d) => {
            const text = notes.get(String(d.path))?.text ?? "";
            const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
            // The synopsis counts too: a chapter that is still a card already says who is in it.
            const planned = `${mockFm(text, "synopsis")}\n${body}`;
            return { path: String(d.path), count: mockMentions(planned, names) };
          })
          .filter((d) => d.count > 0),
      };
    });
  return { rows };
}

function mockProjectsList() {
  return [...manifests.keys()]
    .filter((path) => findNode(state.tree, path))
    .map((path) => {
      let notesUnder = 0;
      for (const p of notes.keys()) if (p.startsWith(`${path}/`)) notesUnder += 1;
      return { path, name: path.split("/").pop() ?? path, notes: notesUnder };
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

const index = { building: false, done: 0, total: 0, lastBuilt: 0, lastDurationMs: 0 };
function indexStatus() {
  return { notes: notes.size, ...index };
}

const RECENT_KEY = "aml.mock.recent";

/** The real `folio_recent` reads a file, so the mock has to survive a reload the same way. */
function loadRecent(): RecentFolio[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as RecentFolio[]) : [];
  } catch {
    return [];
  }
}

function saveRecent(list: RecentFolio[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* private mode: the mock just forgets, as a read-only disk would */
  }
}

const state: { folio: FolioInfo | null; tree: TreeNode[]; recent: RecentFolio[] } = {
  folio: null,
  tree: [
    node("Thesis", "Thesis", "folder", [
      node("chapters", "Thesis/chapters", "folder", [
        node("03 Influence networks.md", "Thesis/chapters/03 Influence networks.md", "note"),
        node("04 Methods.md", "Thesis/chapters/04 Methods.md", "note"),
      ]),
      node("research", "Thesis/research", "folder", [
        node("Rid 2020.pdf", "Thesis/research/Rid 2020.pdf", "file"),
      ]),
    ]),
    node("The Salt Road", "The Salt Road", "folder", [
      node("part one", "The Salt Road/part one", "folder", [
        node("01 Arrival.md", "The Salt Road/part one/01 Arrival.md", "note"),
        node("02 The road.md", "The Salt Road/part one/02 The road.md", "note"),
      ]),
      node("part two", "The Salt Road/part two", "folder", [
        node("03 Salt.md", "The Salt Road/part two/03 Salt.md", "note"),
      ]),
      node("Three.md", "The Salt Road/Three.md", "note"),
    ]),
    node("journal", "journal", "folder", [node("2026-09-09.md", "journal/2026-09-09.md", "note")]),
    node("Inbox.md", "Inbox.md", "note"),
  ],
  recent: loadRecent(),
};

function findNode(tree: TreeNode[], path: string): TreeNode | undefined {
  for (const n of tree) {
    if (n.path === path) return n;
    const hit = findNode(n.children, path);
    if (hit) return hit;
  }
  return undefined;
}

function siblingsOf(path: string): TreeNode[] | undefined {
  const i = path.lastIndexOf("/");
  if (i === -1) return state.tree;
  return findNode(state.tree, path.slice(0, i))?.children;
}

function sortNodes(list: TreeNode[]): void {
  list.sort((x, y) =>
    x.kind === "folder" && y.kind !== "folder"
      ? -1
      : x.kind !== "folder" && y.kind === "folder"
        ? 1
        : x.name.localeCompare(y.name),
  );
}

function insertNode(n: TreeNode): void {
  const list = siblingsOf(n.path);
  if (!list) throw { kind: "notFound", detail: n.path };
  list.push(n);
  sortNodes(list);
}

function removeNode(path: string): TreeNode | undefined {
  const list = siblingsOf(path);
  const i = list?.findIndex((n) => n.path === path) ?? -1;
  if (!list || i === -1) return undefined;
  return list.splice(i, 1)[0];
}

function remap(n: TreeNode, from: string, to: string): TreeNode {
  const path = to + n.path.slice(from.length);
  return {
    ...n,
    path,
    name: path.split("/").pop() ?? path,
    children: n.children.map((c) => remap(c, from, to)),
  };
}

// Spell-check mock: a handful of classic errors and US spellings are "misspelled".
const MISSPELLED = new Set(["teh", "recieve", "color", "organize", "definately"]);
const SUGGEST: Record<string, string[]> = {
  teh: ["the", "tea", "ten"],
  recieve: ["receive"],
  color: ["colour"],
  organize: ["organise"],
  definately: ["definitely"],
};
const added = new Set<string>();

// Sync mock: a tiny state machine standing in for the Syncthing sidecar.
const sync = {
  enabled: false,
  running: false,
  devices: [] as Array<{
    id: string;
    name: string;
    connected: boolean;
    address: string;
    lastSeen: string | null;
    lastConnectionSeconds: number | null;
    paused: boolean;
  }>,
  folders: [] as Array<{
    id: string;
    label: string;
    path: string;
    state: string;
    completion: number;
    needBytes: number;
    needItems: number;
    paused: boolean;
    failures: Array<{ path: string; error: string }>;
    devices: string[];
    error: string | null;
  }>,
  pending: [] as Array<{ id: string; label: string; offeredBy: string; offeredByName: string }>,
};
function syncStatus() {
  return {
    ...sync,
    myId: sync.running ? "AAAAAAA-BBBBBBB-CCCCCCC-DDDDDDD-EEEEEEE-FFFFFFF-GGGGGGG-HHHHHHH" : null,
    version: sync.running ? "v2.1.5" : null,
    guiUrl: "http://127.0.0.1:41384/",
    error: null,
  };
}

/**
 * What `update_check` answers. Null — nothing waiting — so that the launch check in every
 * other spec stays quiet; `update.spec.ts` sets `window.__amlMockUpdate` when it wants one.
 */
type MockUpdate = { version: string; current: string; notes: string; date: string | null };

/**
 * The graph the browser build draws: wiki links between the mock notes, resolved by stem the
 * way the real one resolves them, so the shell can be driven without an index.
 */
function mockGraph(focus: string | null, depth: number) {
  const paths = [...notes.keys()];
  const stem = (p: string) => (p.split("/").pop() ?? p).replace(/\.md$/i, "");
  const counts = new Map<string, number>();
  for (const [from, note] of notes) {
    for (const m of note.text.matchAll(/\[\[([^\]|#]+)/g)) {
      const target = (m[1] ?? "").trim();
      const to = paths.find((p) => stem(p).toLowerCase() === target.toLowerCase());
      if (!to || to === from) continue;
      const key = `${from}\u0000${to}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const edges = [...counts].map(([key, count]) => {
    const [from = "", to = ""] = key.split("\u0000");
    return { from, to, count };
  });

  let keep = new Set(paths);
  let depths: Map<string, number> | null = null;
  if (focus) {
    const near = new Map<string, number>([[focus, 0]]);
    const queue: Array<[string, number]> = [[focus, 0]];
    while (queue.length > 0) {
      const [at, d] = queue.shift() ?? ["", 0];
      if (d >= depth) continue;
      for (const e of edges) {
        for (const next of [e.from === at ? e.to : null, e.to === at ? e.from : null]) {
          if (next && !near.has(next)) {
            near.set(next, d + 1);
            queue.push([next, d + 1]);
          }
        }
      }
    }
    keep = new Set(near.keys());
    depths = near;
  }
  const drawn = edges.filter((e) => keep.has(e.from) && keep.has(e.to));
  // A Bounding first; a note in none that is inside a Project is drawn as the Project's
  // (WP-5.13, `index/graph.rs`), the innermost one.
  const projects = [...manifests.keys()].sort();
  const projectOf = (path: string) =>
    projects.filter((p) => path.startsWith(`${p}/`)).sort((x, y) => y.length - x.length)[0];
  const clusterOf = (path: string) => {
    const bounding = boundings.find((b) => b.notes.includes(path));
    if (bounding) return bounding.id;
    const project = projectOf(path);
    return project ? `project:${project}` : null;
  };
  const nodes = paths
    .filter((p) => keep.has(p))
    .map((path) => ({
      path,
      title: stem(path),
      words: mockWords(notes.get(path)?.text ?? ""),
      outgoing: drawn.filter((e) => e.from === path).reduce((n, e) => n + e.count, 0),
      incoming: drawn.filter((e) => e.to === path).reduce((n, e) => n + e.count, 0),
      cluster: clusterOf(path),
      depth: focus ? (depths?.get(path) ?? 0) : 0,
    }));
  const on = new Set(nodes.map((n) => n.cluster).filter(Boolean));
  // A Project takes a colour no Bounding is using, while there is one.
  const used = boundings.map((b) => b.colour.toLowerCase());
  const spare = [
    ...BOUNDING_PALETTE.filter((c) => !used.includes(c)),
    ...BOUNDING_PALETTE.filter((c) => used.includes(c)),
  ];
  return {
    nodes,
    edges: drawn,
    clusters: [
      ...boundings
        .filter((b) => on.has(b.id))
        .map((b) => ({
          id: b.id,
          name: b.name,
          colour: b.colour,
          notes: nodes.filter((n) => n.cluster === b.id).length,
          kind: "bounding" as const,
        })),
      ...projects
        .map((path, i) => ({
          id: `project:${path}`,
          name: manifests.get(path)?.title || stem(path),
          colour: spare[i % spare.length] as string,
          notes: nodes.filter((n) => n.cluster === `project:${path}`).length,
          kind: "project" as const,
        }))
        .filter((c) => on.has(c.id)),
    ],
    total: paths.length,
    truncated: false,
  };
}

// ---------------------------------------------------------------- Whiteboards (WP-7.7)
// One block, mirroring `src-tauri/src/whiteboards.rs`: a Whiteboard is an `.svg` in a
// Project's `whiteboards/` folder, written only over the copy the caller last read. They are
// kept out of the mock's tree, as the Binder keeps the real folder out of the book.

const whiteboards = new Map<string, { text: string; mtime: number }>();
let whiteboardClock = 1_700_000_100_000;
if (typeof window !== "undefined") {
  // Exposed for e2e: what was written, and a way to play the other machine's part.
  (window as unknown as { __amlMockWhiteboards: typeof whiteboards }).__amlMockWhiteboards =
    whiteboards;
}

function whiteboardAt(path: string): { project: string; name: string } {
  const m = /^(.+)\/whiteboards\/([^/]+)\.svg$/.exec(path);
  const project = m?.[1] ?? "";
  const name = m?.[2] ?? "";
  const plain = !path.includes("\\") && !path.split("/").some((p) => p === "." || p === "..");
  if (!m || !plain || name.startsWith(".") || !manifests.has(project)) {
    throw { kind: "invalidPath", detail: path };
  }
  return { project, name };
}

function whiteboardsOf(project: string) {
  if (!manifests.has(project)) throw { kind: "invalidPath", detail: project };
  return [...whiteboards]
    .filter(([path]) => path.startsWith(`${project}/whiteboards/`))
    .map(([path, file]) => ({ name: whiteboardAt(path).name, path, mtime: file.mtime }))
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

function whiteboardName(raw: string): string | null {
  const name = raw
    .replace(/[/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[. ]+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, 80);
  return name || null;
}

/** `rewrite_refs`: the cards that name `from`, or something under it, name `to` instead. */
function mockRewriteRefs(svg: string, from: string, to: string): string | null {
  const open = svg.indexOf('<metadata id="aml-diagram"');
  const start = open === -1 ? -1 : svg.indexOf(">", open) + 1;
  const end = start <= 0 ? -1 : svg.indexOf("</metadata>", start);
  if (end === -1) return null;
  let changed = false;
  const lines = svg
    .slice(start, end)
    .split("\n")
    .map((line) => {
      if (!line.trimStart().startsWith("node ")) return line;
      const plain = line.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      const next = plain.replace(/ ref="((?:[^"\\]|\\.)*)"/, (whole, raw: string) => {
        const ref = raw.replace(/\\(.)/g, (_m, ch: string) => (ch === "n" ? "\n" : ch));
        const moved =
          ref === from ? to : ref.startsWith(`${from}/`) ? to + ref.slice(from.length) : null;
        if (moved === null) return whole;
        changed = true;
        return ` ref="${moved.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
      });
      return next.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    });
  return changed ? svg.slice(0, start) + lines.join("\n") + svg.slice(end) : null;
}

function mockWhiteboard(cmd: string, a: Record<string, unknown>): unknown {
  switch (cmd) {
    case "whiteboards_list":
      return whiteboardsOf(String(a.project));
    case "whiteboard_new": {
      const project = String(a.project);
      const taken = whiteboardsOf(project).map((w) => w.name.toLowerCase());
      const base = whiteboardName(String(a.name)) ?? "Whiteboard";
      let name = base;
      for (let n = 2; taken.includes(name.toLowerCase()); n += 1) name = `${base} ${n}`;
      // Only a name: nothing is made until the first write.
      return { name, path: `${project}/whiteboards/${name}.svg`, mtime: 0 };
    }
    case "whiteboard_read": {
      const path = String(a.path);
      const { name } = whiteboardAt(path);
      const file = whiteboards.get(path);
      if (!file) throw { kind: "notFound", detail: path };
      return { name, path, text: file.text, mtime: file.mtime };
    }
    case "whiteboard_write": {
      const path = String(a.path);
      const { name } = whiteboardAt(path);
      const disk = whiteboards.get(path)?.mtime ?? null;
      const expected = a.expectedMtime == null ? null : Number(a.expectedMtime);
      if (disk !== expected) throw { kind: "conflict", detail: { disk_mtime: disk ?? 0 } };
      whiteboardClock += 1;
      whiteboards.set(path, { text: String(a.text), mtime: whiteboardClock });
      return { name, path, mtime: whiteboardClock };
    }
    case "whiteboard_rename": {
      const path = String(a.path);
      const { project } = whiteboardAt(path);
      const file = whiteboards.get(path);
      if (!file) throw { kind: "notFound", detail: path };
      const name = whiteboardName(String(a.name));
      if (!name) throw { kind: "invalidPath", detail: String(a.name) };
      const to = `${project}/whiteboards/${name}.svg`;
      const clash = whiteboardsOf(project).some(
        (w) => w.path !== path && w.name.toLowerCase() === name.toLowerCase(),
      );
      if (clash) throw { kind: "alreadyExists", detail: to };
      whiteboards.delete(path);
      whiteboards.set(to, file);
      return { name, path: to, mtime: file.mtime };
    }
    case "whiteboard_trash": {
      const path = String(a.path);
      whiteboardAt(path);
      if (!whiteboards.delete(path)) throw { kind: "notFound", detail: path };
      return null;
    }
    case "whiteboards_follow_rename": {
      let rewritten = 0;
      for (const w of whiteboardsOf(String(a.project))) {
        const file = whiteboards.get(w.path);
        const next = file ? mockRewriteRefs(file.text, String(a.from), String(a.to)) : null;
        if (next === null) continue;
        whiteboardClock += 1;
        whiteboards.set(w.path, { text: next, mtime: whiteboardClock });
        rewritten += 1;
      }
      return rewritten;
    }
    default:
      throw new Error(`dev mock: unhandled command ${cmd}`);
  }
}

export function installDevMocks(): void {
  // Exposed for e2e assertions on what the app wrote.
  (window as unknown as { __amlMockNotes: typeof notes }).__amlMockNotes = notes;
  // The mock keeps no `project.aml.yaml` text, so what one would say is readable here.
  (window as unknown as { __amlMockManifests: typeof manifests }).__amlMockManifests = manifests;
  (window as unknown as { __amlMockConflicts: MockConflict[] }).__amlMockConflicts = conflicts;
  (window as unknown as { __amlMockSnapshots: typeof snapshots }).__amlMockSnapshots = snapshots;
  mockIPC((cmd, args) => {
    const a = (args ?? {}) as Record<string, unknown>;
    switch (cmd) {
      case "app_info":
        return {
          name: "AML",
          version: "0.0.0-browser",
          platform: "browser",
          arch: "mock",
          debug: true,
        };
      case "plugin:dialog|open":
        return MOCK_ROOT;
      case "plugin:dialog|message": {
        // confirm() compares the result with its OK label; always "click" OK in the mock.
        const buttons = a.buttons as { OkCancelCustom?: string[] } | string | undefined;
        return typeof buttons === "object" && buttons.OkCancelCustom
          ? buttons.OkCancelCustom[0]
          : "Ok";
      }
      case "entry_create_note": {
        const path = String(a.path);
        if (findNode(state.tree, path)) throw { kind: "alreadyExists", detail: path };
        notes.set(path, { text: "", mtime: Date.now() });
        insertNode(node(path.split("/").pop() ?? path, path, "note"));
        return { path, mtime: Date.now(), size: 0 };
      }
      case "entry_create_folder": {
        const path = String(a.path);
        if (findNode(state.tree, path)) throw { kind: "alreadyExists", detail: path };
        insertNode(node(path.split("/").pop() ?? path, path, "folder"));
        return null;
      }
      case "entry_rename": {
        const from = String(a.from);
        const to = String(a.to);
        mockRemapBoundings(from, to);
        const n = removeNode(from);
        if (!n) throw { kind: "notFound", detail: from };
        if (findNode(state.tree, to)) throw { kind: "alreadyExists", detail: to };
        insertNode(remap(n, from, to));
        for (const [p, v] of [...notes]) {
          if (p === from || p.startsWith(`${from}/`)) {
            notes.delete(p);
            notes.set(to + p.slice(from.length), v);
          }
        }
        for (const [p, v] of [...snapshots]) {
          if (p === from || p.startsWith(`${from}/`)) {
            snapshots.delete(p);
            snapshots.set(to + p.slice(from.length), v);
          }
        }
        return null;
      }
      case "entry_trash": {
        const path = String(a.path);
        if (!removeNode(path)) throw { kind: "notFound", detail: path };
        for (const p of [...notes.keys()])
          if (p === path || p.startsWith(`${path}/`)) notes.delete(p);
        for (const b of boundings)
          b.notes = b.notes.filter((n) => n !== path && !n.startsWith(`${path}/`));
        return null;
      }
      case "folio_current":
        return state.folio;
      case "folio_recent":
        return state.recent;

      case "folio_open":
      case "folio_create": {
        const path = String(a.path ?? MOCK_ROOT);
        if (path.endsWith("not-a-folio")) throw { kind: "notAFolio", detail: path };
        state.folio = { root: path, name: path.split("/").pop() ?? "Folio", noteCount: 5 };
        state.recent = [
          { path, name: state.folio.name, lastOpened: Date.now() },
          ...state.recent.filter((r) => r.path !== path),
        ];
        saveRecent(state.recent);
        return state.folio;
      }
      case "folio_close":
        state.folio = null;
        return null;
      case "folio_tree":
        if (!state.folio) throw { kind: "noFolioOpen" };
        // Fresh objects each call, as Rust returns them: in-place mutations above must not
        // hand the UI the same reference twice (React would see no change).
        return structuredClone(state.tree);
      case "folio_index": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const out: Array<{
          path: string;
          title: string;
          aliases: string[];
          headings: string[];
          mtime: number;
        }> = [];
        const walk = (nodes: TreeNode[]) => {
          for (const n of nodes) {
            if (n.kind === "folder") walk(n.children);
            else if (n.kind === "note") {
              const text = notes.get(n.path)?.text ?? "";
              const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
              const title = /^title:\s*(.+)$/m.exec(fm)?.[1]?.replace(/^["']|["']$/g, "");
              const aliases =
                /^aliases:\s*\[(.*)\]$/m
                  .exec(fm)?.[1]
                  ?.split(",")
                  .map((a) => a.trim().replace(/^["']|["']$/g, ""))
                  .filter(Boolean) ?? [];
              const headings = [...text.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)].map((m) => m[1] ?? "");
              out.push({
                path: n.path,
                title: title ?? n.name.replace(/\.md$/i, ""),
                aliases,
                headings,
                mtime: notes.get(n.path)?.mtime ?? n.mtime,
              });
            }
          }
        };
        walk(state.tree);
        return out;
      }
      case "note_read": {
        const path = String(a.path);
        const n = notes.get(path) ?? { text: "", mtime: 1 };
        return { path, text: n.text, mtime: n.mtime, size: n.text.length };
      }
      case "note_write": {
        // As Rust does: with the Folio closed there is nowhere for it to go.
        if (!state.folio) throw { kind: "noFolioOpen" };
        const path = String(a.path);
        const before = notes.get(path)?.text ?? "";
        if (!sittings.has(path)) {
          sittings.add(path);
          const newest = snapshots.get(path)?.[0];
          if (before.trim() && newest?.text !== before) mockTakeSnapshot(path, before, null);
        }
        const mtime = Date.now();
        notes.set(path, { text: String(a.text), mtime });
        return { path, mtime, size: String(a.text).length };
      }
      case "asset_write": {
        const name = String(a.fileName);
        const path = `assets/20260910-000000-${name}`;
        // Kept so a diagram written here can be read back and edited, as it is in the app.
        assets.set(path, decodeBase64(String(a.dataBase64)));
        return {
          path,
          markdownPath: path,
          absolute: `/mock/assets/${name}`,
          size: 1,
        };
      }
      case "asset_read_text": {
        const text = assets.get(String(a.target));
        if (text === undefined) throw { kind: "notFound", path: String(a.target) };
        return text;
      }
      case "asset_write_text": {
        assets.set(String(a.target), String(a.text));
        return null;
      }
      case "asset_import": {
        const name = String(a.source).split("/").pop() ?? "image.png";
        return {
          path: `assets/20260910-000000-${name}`,
          markdownPath: `assets/20260910-000000-${name}`,
          absolute: `/mock/assets/${name}`,
          size: 1,
        };
      }
      case "asset_resolve":
        return `/mock/${String(a.target)}`;
      case "spell_check": {
        const words = (a.words as string[]) ?? [];
        return words.filter((w) => MISSPELLED.has(w.toLowerCase()) && !added.has(w));
      }
      case "spell_suggest":
        return SUGGEST[String(a.word).toLowerCase()] ?? [];
      case "spell_add":
        added.add(String(a.word));
        return null;
      case "spell_ignore":
        added.add(String(a.word));
        return null;
      case "conflicts_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return conflicts.map((c) => c.conflict);
      case "conflict_read": {
        const found = conflicts.find((c) => c.conflict.path === String(a.path));
        if (!found) throw { kind: "notFound", detail: String(a.path) };
        return { ...found };
      }
      case "conflict_resolve": {
        const at = conflicts.findIndex((c) => c.conflict.path === String(a.path));
        const [found] = at === -1 ? [] : conflicts.splice(at, 1);
        if (!found) throw { kind: "notFound", detail: String(a.path) };
        const r = a.resolution as { kind: string; text?: string };
        const put = (path: string, text: string) => notes.set(path, { text, mtime: Date.now() });
        if (r.kind === "merge") put(found.conflict.original, r.text ?? "");
        else if (r.kind === "keepCopy") put(found.conflict.original, found.copyText ?? "");
        else if (r.kind === "keepBoth")
          put(
            found.conflict.original.replace(/\.md$/, " (copy from 2026-09-13).md"),
            found.copyText ?? "",
          );
        return null;
      }
      case "snapshots_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return (snapshots.get(String(a.path)) ?? []).map(mockSnapshotInfo);
      case "snapshot_read": {
        const found = snapshots.get(String(a.path))?.find((s) => s.id === String(a.id));
        if (!found) throw { kind: "notFound", detail: String(a.id) };
        return found.text;
      }
      case "snapshot_take": {
        const path = String(a.path);
        const label = a.label ? String(a.label).trim() || null : null;
        return mockSnapshotInfo(mockTakeSnapshot(path, notes.get(path)?.text ?? "", label));
      }
      case "snapshot_restore": {
        const path = String(a.path);
        const found = snapshots.get(path)?.find((s) => s.id === String(a.id));
        if (!found) throw { kind: "notFound", detail: String(a.id) };
        const now = notes.get(path)?.text ?? "";
        if (now !== found.text) {
          if (snapshots.get(path)?.[0]?.text !== now)
            mockTakeSnapshot(path, now, "Before restoring");
          notes.set(path, { text: found.text, mtime: Date.now() });
        }
        const n = notes.get(path) ?? { text: "", mtime: 1 };
        return { path, mtime: n.mtime, size: n.text.length };
      }
      case "snapshots_usage": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const all = [...snapshots.values()].flat();
        return { count: all.length, bytes: all.reduce((n, s) => n + s.text.length, 0) };
      }
      case "sync_open_gui":
        return null;
      case "sync_status":
        return syncStatus();
      case "sync_enable":
        sync.enabled = true;
        sync.running = true;
        return syncStatus();
      case "sync_disable":
        sync.enabled = false;
        sync.running = false;
        return syncStatus();
      case "sync_add_device": {
        const id = String(a.deviceId).toUpperCase();
        if (id.length < 50)
          throw { kind: "invalidPath", detail: "That does not look like a Syncthing Device ID" };
        sync.running = true;
        sync.enabled = true;
        sync.devices = [
          {
            id,
            name: String(a.name || "NAS"),
            connected: true,
            address: "192.168.1.20:22000",
            lastSeen: new Date().toISOString(),
            lastConnectionSeconds: 0,
            paused: false,
          },
        ];
        // The mock NAS immediately offers a folder, as a real one does after accepting us.
        sync.pending = [
          {
            id: "p6tn7-qnz4c",
            label: "Folio",
            offeredBy: id,
            offeredByName: String(a.name || "NAS"),
          },
        ];
        return syncStatus();
      }
      case "sync_remove_device":
        // Syncthing drops a removed device from every folder it was in — which is how a Folio
        // ends up shared with nothing after a Forget and re-add (WP-4.7).
        for (const f of sync.folders) f.devices = f.devices.filter((d) => d !== a.deviceId);
        sync.devices = [];
        sync.pending = [];
        return syncStatus();
      case "sync_accept_folder":
        sync.pending = sync.pending.filter((p) => p.id !== a.folderId);
        sync.folders.push({
          id: String(a.folderId),
          label: String(a.label),
          path: String(a.path),
          state: "idle",
          completion: 100,
          needBytes: 0,
          needItems: 0,
          paused: false,
          failures: [],
          devices: [String(a.deviceId)],
          error: null,
        });
        return syncStatus();
      case "sync_share_folder": {
        // Merging, as `set_folder` does: a folder already at this path gains the device.
        const existing = sync.folders.find((f) => f.path === String(a.path));
        if (existing) {
          if (!existing.devices.includes(String(a.deviceId))) {
            existing.devices.push(String(a.deviceId));
          }
          return syncStatus();
        }
        sync.folders.push({
          id: "writing",
          label: String(a.label ?? "Writing"),
          path: String(a.path),
          state: "syncing",
          completion: 42,
          needBytes: 1024,
          needItems: 1,
          paused: false,
          failures: [],
          devices: [String(a.deviceId)],
          error: null,
        });
        return syncStatus();
      }
      case "sync_is_synced_path":
        return sync.folders.some((f) => String(a.path).startsWith(f.path));
      case "sync_log_tail":
        return ["[mock] syncthing v2.1.5 starting", "[mock] Ready to synchronize"];
      case "index_status":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return indexStatus();
      case "index_rebuild": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        index.building = true;
        index.done = 0;
        index.total = notes.size;
        // A mock build takes about a second so the status bar can be seen to change.
        const tick = () => {
          index.done += 1;
          if (index.done >= index.total) {
            index.building = false;
            index.lastBuilt = Date.now();
            index.lastDurationMs = 900;
          } else setTimeout(tick, 300);
        };
        setTimeout(tick, 300);
        return null;
      }
      case "index_search": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const q = String(a.query ?? "")
          .toLowerCase()
          .trim();
        if (!q) return [];
        return [...notes.entries()]
          .filter(([, n]) => n.text.toLowerCase().includes(q))
          .slice(0, Number(a.limit ?? 40))
          .map(([path, n]) => {
            const at = n.text.toLowerCase().indexOf(q);
            const snippet = `${n.text.slice(Math.max(0, at - 30), at)}«${n.text.slice(at, at + q.length)}»${n.text.slice(at + q.length, at + q.length + 30)}`;
            return { path, title: path.split("/").pop()?.replace(/\.md$/i, "") ?? path, snippet };
          });
      }
      case "link_resolve": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const from = String(a.from);
        return (a.links as Array<{ target: string; kind: string }>).map((l) =>
          mockResolve(from, l.target, l.kind),
        );
      }
      case "link_rename_preview":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockRenamePreview(String(a.from), String(a.to));
      case "link_rename_apply": {
        let applied = 0;
        for (const n of a.notes as ReturnType<typeof mockRenamePreview>["notes"]) {
          const cur = notes.get(n.newPath);
          if (!cur) continue;
          const lines = cur.text.split("\n");
          for (const e of n.edits) {
            if (lines[e.line - 1] === e.before) {
              lines[e.line - 1] = e.after;
              applied++;
            }
          }
          notes.set(n.newPath, { text: lines.join("\n"), mtime: Date.now() });
        }
        return applied;
      }
      case "search_query": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockSearchQuery(String(a.query ?? ""), Number(a.limit ?? 200));
      }
      case "views_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockViews();
      case "view_write": {
        const view = a.view as MockView;
        const name = String(view.name ?? "").trim();
        if (!name) throw { kind: "invalidPath", detail: "a View needs a name" };
        const list = mockViews();
        const id =
          view.id ||
          mockSlug(
            name,
            list.map((v) => v.id),
          );
        const columns = [...new Set(view.columns.map((c) => c.trim()).filter(Boolean))].filter(
          (c) => c !== "title",
        );
        const next = { id, name, query: String(view.query ?? "").trim(), sort: view.sort, columns };
        localStorage.setItem(VIEWS_KEY, JSON.stringify([...list.filter((v) => v.id !== id), next]));
        return mockViews();
      }
      case "view_delete":
        localStorage.setItem(
          VIEWS_KEY,
          JSON.stringify(mockViews().filter((v) => v.id !== String(a.id))),
        );
        return mockViews();
      case "view_rows":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockViewRows(
          String(a.query ?? ""),
          (a.columns as string[]) ?? [],
          String(a.sort ?? ""),
        );
      case "view_cell_write": {
        const notePath = String(a.path);
        const current = notes.get(notePath);
        if (!current) throw { kind: "notFound", detail: notePath };
        const key = String(a.key);
        if ((mockPropValues(current.text).get(key.toLowerCase())?.length ?? 0) > 1)
          throw { kind: "invalidPath", detail: `${key} holds several values in this note` };
        notes.set(notePath, {
          text: mockSetFm(current.text, [[key, String(a.value)]]),
          mtime: Date.now(),
        });
        return null;
      }
      case "boundings_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return boundingsCopy();
      case "bounding_create": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const name = String(a.name).trim();
        if (!name) throw { kind: "invalidPath", detail: "a Bounding needs a name" };
        const used = boundings.map((b) => b.colour);
        const created: MockBounding = {
          id: mockSlug(
            name,
            boundings.map((b) => b.id),
          ),
          name,
          colour:
            BOUNDING_PALETTE.find((c) => !used.includes(c)) ??
            (BOUNDING_PALETTE[boundings.length % BOUNDING_PALETTE.length] as string),
          icon: "",
          notes: [],
        };
        boundings.push(created);
        return { ...created, notes: [] };
      }
      case "bounding_update": {
        const b = mockBounding(String(a.id));
        if (typeof a.name === "string" && a.name.trim()) b.name = a.name.trim();
        if (typeof a.colour === "string") b.colour = a.colour;
        if (typeof a.icon === "string") b.icon = [...a.icon].slice(0, 2).join("");
        return boundingsCopy();
      }
      case "bounding_delete": {
        const i = boundings.findIndex((b) => b.id === String(a.id));
        if (i === -1) throw { kind: "notFound", detail: String(a.id) };
        boundings.splice(i, 1);
        return boundingsCopy();
      }
      case "bounding_add": {
        const b = mockBounding(String(a.id));
        for (const p of a.paths as string[]) if (!b.notes.includes(p)) b.notes.push(p);
        return boundingsCopy();
      }
      case "bounding_remove": {
        const b = mockBounding(String(a.id));
        b.notes = b.notes.filter((n) => !(a.paths as string[]).includes(n));
        return boundingsCopy();
      }
      case "projects_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockProjectsList();
      case "project_read":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockProject(String(a.path));
      case "project_create": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const path = String(a.path);
        if (manifests.has(path)) throw { kind: "alreadyExists", detail: path };
        if (!findNode(state.tree, path)) {
          insertNode(node(path.split("/").pop() ?? path, path, "folder"));
        }
        manifests.set(path, {
          title: String(a.title || "").trim() || (path.split("/").pop() ?? path),
          target: null,
          deadline: null,
          binder: [],
          exclude: [],
          threads: [],
          bible: null,
        });
        return mockProject(path);
      }
      case "project_write": {
        const path = String(a.path);
        const m = manifests.get(path);
        if (!m) throw { kind: "notFound", detail: path };
        if (typeof a.title === "string" && a.title.trim()) m.title = a.title.trim();
        if (typeof a.target === "number") m.target = a.target > 0 ? a.target : null;
        if (typeof a.deadline === "string") m.deadline = a.deadline.trim() || null;
        return mockProject(path);
      }
      case "project_order": {
        const path = String(a.path);
        const m = manifests.get(path);
        if (!m) throw { kind: "notFound", detail: path };
        const next: string[] = [];
        for (const item of [...(a.order as string[]), ...m.binder]) {
          if (item && !next.includes(item)) next.push(item);
        }
        m.binder = next;
        return mockProject(path);
      }
      case "project_include": {
        const path = String(a.path);
        const m = manifests.get(path);
        if (!m) throw { kind: "notFound", detail: path };
        const item = String(a.item);
        if (a.include) m.exclude = m.exclude.filter((p) => p !== item);
        else if (!m.exclude.includes(item)) m.exclude.push(item);
        return mockProject(path);
      }
      case "project_card_write": {
        const notePath = String(a.note);
        const current = notes.get(notePath);
        if (!current) throw { kind: "notFound", detail: notePath };
        const pairs: Array<[string, string]> = [];
        for (const key of ["synopsis", "label", "status"] as const) {
          if (typeof a[key] === "string") pairs.push([key, String(a[key])]);
        }
        notes.set(notePath, { text: mockSetFm(current.text, pairs), mtime: Date.now() });
        return mockProject(String(a.path));
      }
      case "project_threads_write": {
        const path = String(a.path);
        const m = manifests.get(path);
        if (!m) throw { kind: "notFound", detail: path };
        m.threads = mockTidyThreads(a.threads);
        return mockProject(path);
      }
      case "project_note_threads": {
        const notePath = String(a.note);
        const current = notes.get(notePath);
        if (!current) throw { kind: "notFound", detail: notePath };
        const text = mockSetFmList(current.text, "threads", mockTidyThreads(a.threads));
        if (text !== current.text) notes.set(notePath, { text, mtime: Date.now() });
        return mockProject(String(a.path));
      }
      case "project_thread_rename": {
        const path = String(a.path);
        const m = manifests.get(path);
        if (!m) throw { kind: "notFound", detail: path };
        const from = String(a.from).trim();
        const to = String(a.to).trim();
        if (!from || from === to) return mockProject(path);
        const renamed = (threads: string[]) =>
          mockTidyThreads(threads.map((t) => (t === from ? to : t)));
        for (const [notePath, note] of notes) {
          if (!notePath.startsWith(`${path}/`)) continue;
          const threads = mockFmList(note.text, "threads");
          if (!threads.includes(from)) continue;
          notes.set(notePath, {
            text: mockSetFmList(note.text, "threads", renamed(threads)),
            mtime: Date.now(),
          });
        }
        m.threads = renamed(m.threads);
        return mockProject(path);
      }
      case "project_bible_create":
        return mockBibleCreate(String(a.path));
      case "project_appearances":
        return mockAppearances(String(a.path));
      case "project_of_note": {
        const path = String(a.path);
        const owners = [...manifests.keys()].filter((p) => path.startsWith(`${p}/`));
        return owners.sort((x, y) => y.length - x.length)[0] ?? null;
      }
      case "appearance_read":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return readAppearance();
      case "appearance_write": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        localStorage.setItem(APPEARANCE_KEY, JSON.stringify(a.appearance));
        return null;
      }
      case "types_list":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockTypes();
      case "types_by_note":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockTypesByNote();
      case "type_write": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const t = a.type as { id: string; name: string; colour: string; icon: string };
        const id = typeSlug(t.id);
        if (!id) throw { kind: "invalidPath", detail: t.id };
        const saved = savedTypes();
        const entry: MockSavedType = {};
        if (t.name.trim() && t.name.trim() !== typeName(id)) entry.name = t.name.trim();
        if (t.colour && t.colour !== typeColour(id)) entry.colour = t.colour;
        if (t.icon) entry.icon = t.icon;
        // Only decisions are remembered; a type back at its defaults leaves the file.
        if (Object.keys(entry).length === 0) delete saved[id];
        else saved[id] = entry;
        localStorage.setItem(TYPES_KEY, JSON.stringify(saved));
        return mockTypes();
      }
      case "preferences_read":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockPreferences();
      case "preferences_write": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const asked = ((a.preferences as MockPreferences).dailyFolder ?? "").trim();
        const cleaned = mockCleanFolder(asked);
        if (asked && !cleaned) throw { kind: "invalidPath", detail: asked };
        const goal = (a.preferences as MockPreferences).dailyGoal ?? 0;
        const asDays = (n: number | null) => (n && n >= 1 ? Math.round(n) : null);
        const given = a.preferences as MockPreferences;
        const prefs: MockPreferences = {
          dailyFolder: cleaned,
          dailyGoal: goal > 0 ? Math.round(goal) : null,
          snapshotKeepAllDays: asDays(given.snapshotKeepAllDays),
          snapshotKeepDailyDays: asDays(given.snapshotKeepDailyDays),
        };
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        return prefs;
      }
      case "templates_list": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        return [...templates.entries()]
          .map(([name, text]) => ({
            name,
            path: `_templates/${name}.md`,
            noteType: /^---\n(?:[\s\S]*?\n)?type:\s*(\S+)/.exec(text)?.[1] ?? null,
          }))
          .sort((x, y) => x.name.toLowerCase().localeCompare(y.name.toLowerCase()));
      }
      case "note_from_template": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const path = String(a.path);
        if (notes.has(path)) throw { kind: "alreadyExists", detail: path };
        const vars = a.vars as { title: string; date: string; time: string };
        const text = mockRender(templates.get(String(a.template)) ?? "", vars);
        notes.set(path, { text, mtime: Date.now() });
        ensureFolder(mockParentDir(path));
        insertNode(node(path.split("/").pop() ?? path, path, "note"));
        return { path, mtime: Date.now(), size: text.length };
      }
      case "daily_note": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const date = String(a.date);
        const year = date.slice(0, 4);
        const dir = mockDailyFolder();
        const existing = [`${dir}/${year}/${date}.md`, `${dir}/${date}.md`].find((p) =>
          notes.has(p),
        );
        if (existing) return { path: existing, created: false };
        const path = `${dir}/${year}/${date}.md`;
        const text = mockRender(templates.get("daily") ?? "", {
          title: date,
          date,
          time: String(a.time),
        });
        notes.set(path, { text, mtime: Date.now() });
        ensureFolder(`${dir}/${year}`);
        insertNode(node(`${date}.md`, path, "note"));
        return { path, created: true };
      }
      case "daily_dates":
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockDailyDates();
      case "tags_list": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const out: Array<{ tag: string; path: string; title: string }> = [];
        for (const [path, n] of notes) {
          const tags = new Set<string>();
          const fm = /^---\n([\s\S]*?)\n---/.exec(n.text)?.[1] ?? "";
          const listed = /^tags:\s*\[(.*)\]$/m.exec(fm)?.[1];
          for (const t of listed?.split(",") ?? []) if (t.trim()) tags.add(t.trim().toLowerCase());
          const body = n.text.slice(fm ? fm.length + 8 : 0).replace(/```[\s\S]*?```/g, "");
          for (const m of body.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu))
            if (m[1] && !/^\d+$/.test(m[1])) tags.add(m[1].replace(/\/+$/, "").toLowerCase());
          const title = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
          for (const tag of tags) out.push({ tag, path, title });
        }
        return out.sort((x, y) => x.tag.localeCompare(y.tag) || x.path.localeCompare(y.path));
      }
      case "tag_notes": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const tag = String(a.tag).replace(/^#/, "").toLowerCase();
        const seen = new Set<string>();
        for (const [path, n] of notes)
          if (new RegExp(`#${tag}(?:/|\\b)`, "i").test(n.text)) seen.add(path);
        return [...seen].sort();
      }
      case "backlinks": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const path = String(a.path);
        const out: Array<{
          source: string;
          sourceTitle: string;
          line: number;
          context: string;
          section: string | null;
          kind: string;
        }> = [];
        for (const [source, n] of notes) {
          if (source === path) continue;
          let section: string | null = null;
          n.text.split("\n").forEach((line, i) => {
            const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
            if (h) section = h[1] ?? null;
            for (const m of line.matchAll(/\[\[([^\]|#]+)/g)) {
              if (mockResolve(source, (m[1] ?? "").trim(), "wiki") === path)
                out.push({
                  source,
                  sourceTitle:
                    mockStem(source) === "04 methods"
                      ? "04 Methods"
                      : (source.split("/").pop() ?? source).replace(/\.md$/i, ""),
                  line: i + 1,
                  context: line.trim(),
                  section,
                  kind: "wiki",
                });
            }
          });
        }
        return out;
      }
      case "unlinked_mentions": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        const path = String(a.path);
        const name = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
        const out: Array<{
          source: string;
          sourceTitle: string;
          line: number;
          context: string;
          matched: string;
          section: string | null;
        }> = [];
        for (const [source, n] of notes) {
          if (source === path) continue;
          let section: string | null = null;
          n.text.split("\n").forEach((line, i) => {
            const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
            if (h) section = h[1] ?? null;
            const bare = line.replace(/\[\[[^\]]*\]\]/g, (x) => " ".repeat(x.length));
            const at = bare.toLowerCase().indexOf(name.toLowerCase());
            if (at !== -1)
              out.push({
                source,
                sourceTitle: (source.split("/").pop() ?? source).replace(/\.md$/i, ""),
                line: i + 1,
                context: line.trim(),
                matched: line.slice(at, at + name.length),
                section,
              });
          });
        }
        return out;
      }
      case "link_mention_apply": {
        const n = notes.get(String(a.source));
        if (!n) return false;
        const lines = n.text.split("\n");
        const idx = Number(a.line) - 1;
        const matched = String(a.matched);
        const target = String(a.target);
        const at = lines[idx]?.indexOf(matched) ?? -1;
        if (at === -1) return false;
        const link = matched === target ? `[[${target}]]` : `[[${target}|${matched}]]`;
        lines[idx] = `${lines[idx]?.slice(0, at)}${link}${lines[idx]?.slice(at + matched.length)}`;
        notes.set(String(a.source), { text: lines.join("\n"), mtime: Date.now() });
        return true;
      }
      // The updater: the browser build has no bundle to replace, so the mock offers an
      // update and refuses to install it — which is what the real thing does in dev too.
      case "graph_build": {
        if (!state.folio) throw { kind: "noFolioOpen" };
        return mockGraph(a.focus ? String(a.focus) : null, Number(a.depth) || 1);
      }
      case "update_check":
        return (window as unknown as { __amlMockUpdate?: MockUpdate }).__amlMockUpdate ?? null;
      case "update_install":
        throw { kind: "install", detail: "a browser tab has no bundle to replace" };
      case "whiteboards_list":
      case "whiteboard_new":
      case "whiteboard_read":
      case "whiteboard_write":
      case "whiteboard_rename":
      case "whiteboard_trash":
      case "whiteboards_follow_rename":
        return mockWhiteboard(cmd, a);
      case "plugin:event|listen":
        return 1;
      case "plugin:event|unlisten":
        return null;
      default:
        throw new Error(`dev mock: unhandled command ${cmd}`);
    }
  });

  // `mockIPC` installs the invoke bridge but not the asset protocol, and an image asks for
  // that the moment it is inserted — without this every image logs an unhandled rejection.
  const internals = (window as unknown as { __TAURI_INTERNALS__?: Record<string, unknown> })
    .__TAURI_INTERNALS__;
  if (internals) {
    internals.convertFileSrc = (path: string) => `/mock-asset/${encodeURIComponent(path)}`;
  }
}
