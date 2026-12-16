import YAML from "yaml";

/** One front-matter field as shown in the Properties panel. */
export interface Field {
  key: string;
  value: unknown;
  kind: "text" | "number" | "boolean" | "list" | "date" | "other";
}

export function parseFields(yaml: string): Field[] {
  if (!yaml.trim()) return [];
  let data: unknown;
  try {
    data = YAML.parse(yaml);
  } catch {
    return [];
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data as Record<string, unknown>).map(([key, value]) => ({
    key,
    value,
    kind: kindOf(value),
  }));
}

function kindOf(v: unknown): Field["kind"] {
  // `role:` with nothing after it is an empty text field waiting to be filled in — which is
  // what every field of a note fresh from a Template is — not a value called "null".
  if (v === null || v === undefined) return "text";
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}$/.test(v) ? "date" : "text";
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  if (Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number"))
    return "list";
  if (v instanceof Date) return "date";
  return "other";
}

/** Serialises fields back to YAML (block style, no trailing newline, key order preserved). */
export function toYaml(fields: Field[]): string {
  if (fields.length === 0) return "";
  const obj: Record<string, unknown> = {};
  for (const f of fields) obj[f.key] = f.value;
  // An empty key is written back as it was typed, `role:`, and never as `role: null`:
  // changing one property must not rewrite the others.
  return YAML.stringify(obj, { lineWidth: 0, indent: 2, nullStr: "" }).replace(/\n+$/, "");
}

/** How one value is written. Never folded, and a line break is `\n` inside quotes: the index
 * reads a property a line at a time, so a synopsis written as a block would show as `|-`. */
const ONE_LINE = {
  lineWidth: 0,
  indent: 2,
  nullStr: "",
  blockQuote: false,
  flowCollectionPadding: false,
  doubleQuotedMinMultiLineLength: Number.MAX_SAFE_INTEGER,
} as const;

/** True when `line` is the top-level `key:` line: not a nested one, not a list item. */
function isKeyLine(line: string, key: string): boolean {
  const at = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'#-][^:]*|-[^\s:][^:]*)\s*:(?:\s|$)/.exec(line)?.[1];
  return at !== undefined && at.trim().replace(/^(["'])(.*)\1$/, "$2") === key;
}

/** The key's line and every line that continues it: `front_matter.rs::span`, in TypeScript. */
function spanOf(lines: string[], key: string): { from: number; to: number } | null {
  const from = lines.findIndex((l) => isKeyLine(l, key));
  if (from === -1) return null;
  const bare = /:\s*$/.test(lines[from] ?? "");
  let to = from + 1;
  for (let i = to; i < lines.length; i++) {
    const line = lines[i] ?? "";
    // A blank line belongs to the value only if the value goes on after it.
    if (line.trim() === "") continue;
    if (!/^\s/.test(line) && !(bare && /^-(\s|$)/.test(line))) break;
    to = i + 1;
  }
  return { from, to };
}

function emit(key: string, value: unknown, was: string): string {
  const doc = new YAML.Document({ [key]: value });
  const old = YAML.parseDocument(was).contents;
  const before = YAML.isMap(old) ? old.items[0]?.value : null;
  const node = doc.get(key, true);
  // A list written `[a, b]` stays written that way.
  if (YAML.isSeq(node) && YAML.isSeq(before) && before.flow) node.flow = true;
  const text = doc.toString(ONE_LINE).replace(/\n+$/, "");
  const comment = YAML.isScalar(before) ? before.comment : null;
  return comment && !text.includes("\n") && !comment.includes("\n") ? `${text} #${comment}` : text;
}

/**
 * `yaml` with its fields made to be `next`, touching only the lines of the keys that differ.
 *
 * Writing the whole block out again loses whatever `parseFields` does not carry: comments,
 * quoting, `isbn: 0123456789` — and, when the block has a mistake in it that YAML cannot read
 * past, everything. A card is edited this way on every click of the Desk (WP-5.12), so the
 * rule is the one Rust keeps (`front_matter.rs`): what was not edited is left as it was
 * written.
 */
export function patchYaml(yaml: string, next: Field[]): string {
  const before = new Map(parseFields(yaml).map((f) => [f.key, f.value]));
  const lines = yaml.trim() ? yaml.replace(/\n+$/, "").split("\n") : [];
  for (const key of before.keys()) {
    if (next.some((f) => f.key === key)) continue;
    const at = spanOf(lines, key);
    if (at) lines.splice(at.from, at.to - at.from);
  }
  for (const { key, value } of next) {
    if (before.has(key) && JSON.stringify(before.get(key)) === JSON.stringify(value)) continue;
    const at = spanOf(lines, key);
    if (!at) lines.push(...emit(key, value, "").split("\n"));
    else {
      const was = lines.slice(at.from, at.to).join("\n");
      lines.splice(at.from, at.to - at.from, ...emit(key, value, was).split("\n"));
    }
  }
  return lines.join("\n");
}

/** Parses what the user typed into a field editor back into a value of the field's kind. */
export function coerce(kind: Field["kind"], raw: string): unknown {
  switch (kind) {
    case "number": {
      const n = Number(raw);
      return Number.isNaN(n) ? raw : n;
    }
    case "boolean":
      return raw === "true";
    case "list":
      return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    case "text":
      // Emptied, it goes back to being an empty key rather than an empty string in quotes.
      if (raw.trim() === "") return null;
      // A text field that now holds a plain number or boolean becomes that type — but only a
      // number that reads back as it was typed: `007` and `1.50` are text, and stay whole.
      if (/^-?\d+(\.\d+)?$/.test(raw.trim()) && String(Number(raw)) === raw.trim()) {
        return Number(raw);
      }
      if (raw === "true" || raw === "false") return raw === "true";
      return raw;
    default:
      return raw;
  }
}

export function display(field: Field): string {
  if (field.kind === "list") return (field.value as unknown[]).join(", ");
  if (field.kind === "other") return YAML.stringify(field.value).replace(/\n+$/, "");
  if (field.value instanceof Date) return field.value.toISOString().slice(0, 10);
  return String(field.value ?? "");
}

export function setField(fields: Field[], key: string, value: unknown): Field[] {
  const kind = kindOf(value);
  const i = fields.findIndex((f) => f.key === key);
  if (i === -1) return [...fields, { key, value, kind }];
  return fields.map((f, j) => (j === i ? { key, value, kind } : f));
}

export function removeField(fields: Field[], key: string): Field[] {
  return fields.filter((f) => f.key !== key);
}
