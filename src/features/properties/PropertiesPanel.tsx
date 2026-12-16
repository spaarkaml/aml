import { useState } from "react";
import { Icon } from "@/app/icons";
import { useEditorStore } from "@/features/editor/store";
import { useTypesStore } from "@/features/types/store";
import { TypeBadge } from "@/features/types/TypeBadge";
import { applyYaml, currentYaml } from "./edit";
import {
  coerce,
  display,
  type Field,
  parseFields,
  removeField,
  setField,
  toYaml,
} from "./frontmatter";
import styles from "./PropertiesPanel.module.css";

/**
 * The note's type, and the fields that type expects (WP-3.3).
 *
 * `type:` is an ordinary front-matter field — it is still written into the note as one, and
 * the list below still shows it. What this adds is a picker over the types the Folio already
 * knows, so the value is one you can search for rather than one you have to remember how to
 * spell, and a row of the properties this type's template declares but this note is missing.
 */
function TypeRow({
  fields,
  hidden,
  update,
}: {
  fields: Field[];
  /** Keys with an editor of their own elsewhere: not offered here either. */
  hidden: ReadonlySet<string>;
  update: (next: Field[]) => void;
}) {
  const list = useTypesStore((s) => s.list);
  const find = useTypesStore((s) => s.find);
  const raw = fields.find((f) => f.key === "type")?.value;
  const current = find(typeof raw === "string" ? raw : null);
  const missing = (current?.fields ?? []).filter(
    (k) => !hidden.has(k) && !fields.some((f) => f.key === k),
  );

  return (
    <section className={styles.type} data-testid="type-row">
      <div className={styles.typePick}>
        <TypeBadge type={current} />
        <select
          className={styles.select}
          value={current?.id ?? (typeof raw === "string" ? raw : "")}
          aria-label="Note type"
          data-testid="type-select"
          onChange={(e) => {
            const id = e.target.value;
            update(id ? setField(fields, "type", id) : removeField(fields, "type"));
          }}
        >
          <option value="">No type</option>
          {/* A hand-typed type the Folio has never seen is still offered, so choosing
              another does not silently look like the note never had one. */}
          {!current && typeof raw === "string" && raw ? <option value={raw}>{raw}</option> : null}
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      {missing.length > 0 ? (
        <p className={styles.missing} data-testid="type-fields">
          <span className={styles.missingLabel}>Add:</span>
          {missing.map((key) => (
            <button
              key={key}
              type="button"
              className={styles.fieldButton}
              onClick={() => update(setField(fields, key, ""))}
              data-testid={`type-field-${key}`}
            >
              {key}
            </button>
          ))}
        </p>
      ) : null}
    </section>
  );
}

/**
 * A text box that shows the note's value until you type in it (WP-5.13). It is not given a
 * value once and left with it: a property changed anywhere else — another section of the
 * Context panel, a card, undo — is what it shows from then on, and leaving a box you did not
 * type in writes nothing. It used to hold the text it was first drawn with, so clicking into
 * a field and out again could put back a value that had since been changed elsewhere.
 */
function useDraft(shown: string, commit: (text: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  return {
    value: draft ?? shown,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      if (draft !== null && draft !== shown) commit(draft);
      setDraft(null);
    },
  };
}

function ValueInput({ field, onCommit }: { field: Field; onCommit: (value: unknown) => void }) {
  const draft = useDraft(display(field), (text) => {
    const v = coerce(field.kind, text);
    if (display({ ...field, value: v }) !== display(field)) onCommit(v);
  });
  return (
    <input
      className={styles.input}
      aria-label={field.key}
      {...draft}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function RawYaml({ yaml }: { yaml: string }) {
  const draft = useDraft(yaml, (text) => {
    const next = text.replace(/\n+$/, "");
    if (next !== yaml) applyYaml(next);
  });
  return <textarea className={styles.raw} aria-label="Front matter YAML" {...draft} />;
}

export function PropertiesPanel({
  owned,
}: {
  /**
   * The keys something else on screen is already editing for this note (WP-5.13): the Context
   * panel's Project section has the synopsis, the status and the label, and Goals has the
   * target. They are left out of the list so a property is edited in one place; the YAML view
   * still shows the front matter whole.
   */
  owned?: (fields: Field[], path: string) => readonly string[];
} = {}) {
  const path = useEditorStore((s) => s.path);
  // Re-render on every document change so the fields stay current.
  useEditorStore((s) => s.doc);
  const [rawMode, setRawMode] = useState(false);
  const [newKey, setNewKey] = useState("");
  if (!path) return <p className={styles.empty}>Open a note to see its properties.</p>;

  const yaml = currentYaml();
  const fields = parseFields(yaml);
  const update = (next: Field[]) => applyYaml(toYaml(next));
  // `type` is a field like any other and the YAML view shows it, but the picker above is a
  // better editor for it than a text box, so it is not listed twice. The same goes for a
  // key another section owns.
  const hidden = new Set(["type", ...(owned?.(fields, path) ?? [])]);

  return (
    // Keyed by the note: something half typed belongs to the note it was typed in, and a jump
    // to another one by shortcut must not carry it into that note's front matter.
    <div key={path} className={styles.panel} data-testid="properties-panel">
      {rawMode ? null : <TypeRow fields={fields} hidden={hidden} update={update} />}
      {rawMode ? (
        <RawYaml yaml={yaml} />
      ) : (
        <dl className={styles.list}>
          {fields
            .filter((f) => !hidden.has(f.key))
            .map((f) => (
              <div className={styles.row} key={f.key}>
                <dt className={styles.key}>{f.key}</dt>
                <dd className={styles.value}>
                  {f.kind === "boolean" ? (
                    <input
                      type="checkbox"
                      checked={f.value === true}
                      aria-label={f.key}
                      onChange={(e) => update(setField(fields, f.key, e.target.checked))}
                    />
                  ) : (
                    <ValueInput field={f} onCommit={(v) => update(setField(fields, f.key, v))} />
                  )}
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Remove ${f.key}`}
                    onClick={() => update(removeField(fields, f.key))}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </dd>
              </div>
            ))}
        </dl>
      )}
      <form
        className={styles.add}
        onSubmit={(e) => {
          e.preventDefault();
          const key = newKey.trim();
          if (!key || fields.some((f) => f.key === key)) return;
          update(setField(fields, key, ""));
          setNewKey("");
        }}
      >
        <input
          className={styles.input}
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          placeholder="Add property…"
          aria-label="New property name"
        />
        <button type="submit" className={styles.small}>
          Add
        </button>
        <button
          type="button"
          className={styles.small}
          onClick={() => setRawMode((m) => !m)}
          data-testid="properties-raw"
        >
          {rawMode ? "Fields" : "YAML"}
        </button>
      </form>
    </div>
  );
}
