import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { useEditorStore } from "@/features/editor/store";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useFolioStore } from "@/features/folio/store";
import { useProjectStore } from "@/features/project/store";
import { openNoteAt } from "@/features/quickopen/store";
import type { TreeNode } from "@/ipc";
import { useViewsStore } from "./store";
import styles from "./ViewScreen.module.css";
import {
  BUILT_IN,
  cellText,
  columnLabel,
  isEditable,
  isNumeric,
  newRowFor,
  nextSort,
  sortOf,
} from "./view";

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
  const notePath = useEditorStore((s) => s.path);
  const projectScreen = useProjectStore((s) => s.screen);

  const [query, setQuery] = useState(view?.query ?? "");
  const [naming, setNaming] = useState(false);
  const [editing, setEditing] = useState<{ path: string; key: string } | null>(null);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A different View is a different query; the field follows the View, not the other way.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the id is the signal, not the text
  useEffect(() => {
    setQuery(view?.query ?? "");
    setEditing(null);
    setArmed(false);
    setNewName(null);
  }, [view?.id]);

  // Opening a note, or a Project screen, is how you leave: the page can show one thing.
  const was = useRef(notePath);
  useEffect(() => {
    if (notePath !== was.current) {
      was.current = notePath;
      close();
    }
  }, [notePath, close]);
  useEffect(() => {
    if (projectScreen) close();
  }, [projectScreen, close]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  if (!view) return null;

  const sort = sortOf(view.sort);
  const shown = new Set(view.columns.map((c) => c.toLowerCase()));
  const offered = [...BUILT_IN, ...(rows?.keys ?? [])].filter(
    (k, i, all) => !shown.has(k) && all.indexOf(k) === i,
  );
  const wordsAt = view.columns.findIndex((c) => isNumeric(c));
  const totalWords =
    wordsAt === -1
      ? null
      : (rows?.rows ?? []).reduce((sum, r) => sum + (Number(r.cells[wordsAt]?.[0]) || 0), 0);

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

  // The direction is a fact about the column, so it is the header cell that states it.
  const ariaSort = (key: string) =>
    sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined;

  const sortButton = (key: string) => (
    <button
      type="button"
      className={styles.sort}
      onClick={() => void update({ sort: nextSort(view.sort, key) })}
      data-sorted={sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined}
      data-testid={`view-sort-${key}`}
    >
      {columnLabel(key)}
      {sort.key === key ? (
        <span className={sort.descending ? styles.arrowDown : styles.arrowUp} aria-hidden="true" />
      ) : null}
    </button>
  );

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
        {newRow && newName !== null ? (
          <input
            className={styles.newName}
            value={newName}
            // biome-ignore lint/a11y/noAutofocus: the field appears because the user asked for it
            autoFocus
            placeholder={`Name of the ${newRow.type}`}
            aria-label={`Name of the new ${newRow.type}`}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={() => setNewName(null)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setNewName(null);
              if (e.key !== "Enter") return;
              const name = newName;
              // Stays open and empty: several in a row is several names and several Enters.
              setNewName("");
              if (name.trim()) void addRow(newRow.type, newRow.dir, name);
            }}
            data-testid="view-new-name"
          />
        ) : newRow ? (
          <button
            type="button"
            className={styles.add}
            onClick={() => setNewName("")}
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
        <div className={styles.scroller}>
          <table className={styles.table} data-testid="view-table">
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort("title")}>
                  {sortButton("title")}
                </th>
                {view.columns.map((key) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={ariaSort(key)}
                    data-numeric={isNumeric(key) ? "" : undefined}
                  >
                    <span className={styles.heading}>
                      {sortButton(key)}
                      <button
                        type="button"
                        className={styles.removeColumn}
                        onClick={() =>
                          void update({
                            columns: view.columns.filter((c) => c !== key),
                            // A sort on a column that is no longer there is a sort on nothing.
                            sort: sort.key === key ? "" : view.sort,
                          })
                        }
                        aria-label={`Remove the ${columnLabel(key)} column`}
                        data-testid={`view-remove-${key}`}
                      >
                        <Icon name="close" size={11} />
                      </button>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.rows.map((row) => (
                <tr key={row.path} data-testid="view-row" data-path={row.path}>
                  <th scope="row">
                    <button
                      type="button"
                      className={styles.open}
                      onClick={() => {
                        openNoteAt(row.path, null);
                        close();
                      }}
                      title={row.path}
                      data-testid="view-open"
                    >
                      {row.title}
                    </button>
                  </th>
                  {view.columns.map((key, i) => {
                    const values = row.cells[i] ?? [];
                    const here = editing?.path === row.path && editing.key === key;
                    const can = isEditable(key, values);
                    return (
                      <td
                        key={key}
                        data-numeric={isNumeric(key) ? "" : undefined}
                        data-key={key}
                        data-testid="view-cell"
                      >
                        {here ? (
                          <input
                            className={styles.cellInput}
                            defaultValue={values[0] ?? ""}
                            // biome-ignore lint/a11y/noAutofocus: the field replaces the cell that was clicked
                            autoFocus
                            aria-label={`${columnLabel(key)} of ${row.title}`}
                            onBlur={(e) => {
                              setEditing(null);
                              const value = e.target.value.trim();
                              if (value !== (values[0] ?? "")) void setCell(row.path, key, value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.currentTarget.blur();
                              if (e.key === "Escape") {
                                // Leave without the blur handler seeing a change.
                                e.currentTarget.value = values[0] ?? "";
                                e.currentTarget.blur();
                              }
                            }}
                            data-testid="view-cell-input"
                          />
                        ) : can ? (
                          <button
                            type="button"
                            className={styles.cell}
                            onClick={() => setEditing({ path: row.path, key })}
                          >
                            {cellText(key, values)}
                          </button>
                        ) : (
                          <span
                            className={styles.fixed}
                            title={
                              values.length > 1
                                ? "Several values — edit them in the note"
                                : undefined
                            }
                          >
                            {cellText(key, values)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {totalWords !== null ? (
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {view.columns.map((key, i) => (
                    <td key={key} data-numeric={isNumeric(key) ? "" : undefined}>
                      {i === wordsAt ? (
                        <span data-testid="view-total">{totalWords.toLocaleString("en-AU")}</span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      ) : null}

      {adding ? (
        <ContextMenu x={adding.x} y={adding.y} items={addItems} onClose={() => setAdding(null)} />
      ) : null}
    </div>
  );
}
