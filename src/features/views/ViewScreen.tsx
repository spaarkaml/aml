import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useFolioStore } from "@/features/folio/store";
import { openNoteAt } from "@/features/quickopen/store";
import type { TreeNode } from "@/ipc";
import { NoteTable } from "./NoteTable";
import { useViewsStore } from "./store";
import styles from "./ViewScreen.module.css";
import { BUILT_IN, columnLabel, newRowFor, nextSort, sortOf } from "./view";

/** Every folder in the Folio, as paths: where a new row of a View could go. */
function foldersIn(tree: TreeNode[], out: string[] = []): string[] {
  for (const node of tree) {
    if (node.kind !== "folder") continue;
    out.push(node.path);
    foldersIn(node.children, out);
  }
  return out;
}

/** How long the query field waits after a keystroke before running what is in it. */
const PREVIEW_MS = 250;

/**
 * A View in the page (WP-7.6): a saved query as a table, one row per note and one column per
 * property. It takes the page for the same reason the Project screen does — a table wants the
 * width — and it holds nothing of its own: every cell is a note's front matter, read from the
 * index and written back to the note.
 */
export function ViewScreen() {
  const view = useViewsStore((s) => s.view);
  const rows = useViewsStore((s) => s.rows);
  const loading = useViewsStore((s) => s.loading);
  const error = useViewsStore((s) => s.error);
  const update = useViewsStore((s) => s.update);
  const preview = useViewsStore((s) => s.preview);
  const close = useViewsStore((s) => s.close);
  const remove = useViewsStore((s) => s.remove);
  const setCell = useViewsStore((s) => s.setCell);
  const addRow = useViewsStore((s) => s.addRow);
  const tree = useFolioStore((s) => s.tree);

  const [query, setQuery] = useState(view?.query ?? "");
  const [naming, setNaming] = useState(false);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [addingRow, setAddingRow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A different View is a different query; the field follows the View, not the other way.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the id is the signal, not the text
  useEffect(() => {
    setQuery(view?.query ?? "");
    setArmed(false);
    setAddingRow(false);
  }, [view?.id]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  if (!view) return null;

  const sort = sortOf(view.sort);
  const shown = new Set(view.columns.map((c) => c.toLowerCase()));
  const offered = [...BUILT_IN, ...(rows?.keys ?? [])].filter(
    (k, i, all) => !shown.has(k) && all.indexOf(k) === i,
  );

  // A View of one Type can gain a note of that Type: the Cast can gain a character.
  const newRow = newRowFor(view.query, foldersIn(tree));

  const typeQuery = (text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void preview(text), PREVIEW_MS);
  };
  const commitQuery = () => {
    if (timer.current) clearTimeout(timer.current);
    if (query.trim() !== view.query) void update({ query: query.trim() });
  };

  const addItems: MenuItem[] = offered.map((key) => ({
    label: columnLabel(key),
    run: () => void update({ columns: [...view.columns, key] }),
  }));

  return (
    <div className={styles.screen} data-testid="view-screen">
      <header className={styles.head}>
        {naming ? (
          <input
            className={styles.nameInput}
            defaultValue={view.name}
            // biome-ignore lint/a11y/noAutofocus: the field replaces the title that was clicked
            autoFocus
            aria-label="View name"
            onBlur={(e) => {
              setNaming(false);
              const name = e.target.value.trim();
              if (name && name !== view.name) void update({ name });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setNaming(false);
            }}
            data-testid="view-name-input"
          />
        ) : (
          <button
            type="button"
            className={styles.name}
            onClick={() => setNaming(true)}
            title="Rename this View"
            data-testid="view-name"
          >
            {view.name}
          </button>
        )}
        <span className={styles.count} data-testid="view-count">
          {loading || !rows
            ? ""
            : `${rows.total.toLocaleString("en-AU")} ${rows.total === 1 ? "note" : "notes"}${
                rows.total > rows.rows.length ? ` (showing ${rows.rows.length})` : ""
              }`}
        </span>
        <button
          type="button"
          className={armed ? styles.danger : styles.quiet}
          onClick={() => (armed ? void remove(view.id) : setArmed(true))}
          onBlur={() => setArmed(false)}
          data-testid="view-delete"
        >
          {armed ? "Delete this View?" : "Delete View"}
        </button>
        <button
          type="button"
          className={styles.close}
          onClick={close}
          aria-label="Close the View"
          data-testid="view-close"
        >
          <Icon name="close" size={14} />
        </button>
      </header>

      <div className={styles.bar}>
        <span className={styles.barIcon}>
          <Icon name="search" size={14} />
        </span>
        <input
          className={styles.query}
          value={query}
          onChange={(e) => typeQuery(e.target.value)}
          onBlur={commitQuery}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitQuery();
          }}
          placeholder="type:character  status:draft  tag:todo  path:Thesis…"
          // A View that asks nothing yet is waiting for exactly this field.
          // biome-ignore lint/a11y/noAutofocus: a new View has nothing else to do first
          autoFocus={view.query === ""}
          aria-label="View query"
          spellCheck={false}
          data-testid="view-query"
        />
        {newRow && addingRow ? (
          // The shared name field (WP-5.13): Enter makes the row and leaves the field ready
          // for the next, and clicking away makes it too — this one used to throw away a
          // name it was left with, where the same click keeps it everywhere else.
          <InlineField
            keepOpen
            className={styles.newName}
            placeholder={`Name of the ${newRow.type}`}
            label={`Name of the new ${newRow.type}`}
            testId="view-new-name"
            onCommit={async (name) => {
              await addRow(newRow.type, newRow.dir, name);
            }}
            onCancel={() => setAddingRow(false)}
          />
        ) : newRow ? (
          <button
            type="button"
            className={styles.add}
            onClick={() => setAddingRow(true)}
            title={`A new ${newRow.type}${newRow.dir ? ` in ${newRow.dir}` : ""}, from its Template`}
            data-testid="view-new-row"
          >
            <Icon name="plus" size={13} />
            {columnLabel(newRow.type)}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.add}
          disabled={offered.length === 0}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setAdding({ x: box.left, y: box.bottom + 4 });
          }}
          data-testid="view-add-column"
        >
          <Icon name="plus" size={13} />
          Column
        </button>
      </div>

      {error || rows?.error ? (
        <p className={styles.error} role="alert">
          {error ?? rows?.error}
        </p>
      ) : null}

      {!query.trim() ? (
        <p className={styles.empty} data-testid="view-empty">
          Type a query to choose the notes — <code>type:character</code>, <code>tag:todo</code>,{" "}
          <code>status:draft</code>. Any front-matter key works the same way.
        </p>
      ) : rows && rows.rows.length === 0 && !rows.error ? (
        <p className={styles.empty} data-testid="view-empty">
          <code>{query}</code> matches no notes.
        </p>
      ) : rows && rows.rows.length > 0 ? (
        <NoteTable
          prefix="view"
          columns={view.columns}
          rows={rows.rows}
          sort={sort}
          onSort={(key) => void update({ sort: nextSort(view.sort, key) })}
          onRemoveColumn={(key) =>
            void update({
              columns: view.columns.filter((c) => c !== key),
              // A sort on a column that is no longer there is a sort on nothing.
              sort: sort.key === key ? "" : view.sort,
            })
          }
          onOpen={(row) => {
            openNoteAt(row.path, null);
            close();
          }}
          onSetCell={(row, key, value) => void setCell(row.path, key, value)}
        />
      ) : null}

      {adding ? (
        <ContextMenu x={adding.x} y={adding.y} items={addItems} onClose={() => setAdding(null)} />
      ) : null}
    </div>
  );
}
