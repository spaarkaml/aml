import { type HTMLAttributes, type ReactNode, useState } from "react";
import { Icon } from "@/app/icons";
import styles from "./NoteTable.module.css";
import { cellText, columnLabel, isEditable, isNumeric, type Sort } from "./view";

/** What the table needs of a row: which note, what to call it, and a cell per column. */
export interface TableRow {
  path: string;
  title: string;
  /** One list of values per column, in the order of `columns`. */
  cells: string[][];
}

interface Props<R extends TableRow> {
  /**
   * The start of every test id (`view` → `view-sort-title`, `view-row`, `view-cell`…), so a
   * View and the Outliner can be told apart on one screen and neither's tests need to know
   * about the other.
   */
  prefix: string;
  /** The columns after the title, as keys. */
  columns: string[];
  rows: R[];
  sort: Sort;
  /** A header was clicked; what a click means (two states or three) is the caller's. */
  onSort: (key: string) => void;
  /** With this, a column grows a button that takes it away. */
  onRemoveColumn?: (key: string) => void;
  /** The title was clicked. Left out, the title is plain text and the row is the target. */
  onOpen?: (row: R) => void;
  onSetCell: (row: R, key: string, value: string) => void;
  /** Whether a cell can be typed into. Default: a front-matter key holding at most one value. */
  canEdit?: (key: string, values: string[], row: R) => boolean;
  /** A column's heading. Default: `columnLabel`, which is what a View calls them. */
  labelOf?: (key: string) => string;
  /** What a cell reads as. Default: `cellText`. */
  format?: (key: string, values: string[], row: R) => string;
  /**
   * A cell drawn some other way — a tick, a choice of Types. Return undefined to leave the
   * cell to the table.
   */
  renderCell?: (row: R, key: string, values: string[]) => ReactNode | undefined;
  /** Attributes for a row: what makes it selectable, and anything the caller's tests look for. */
  rowProps?: (row: R) => HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, unknown>;
  /** A heading to put in front of this row — a part's name — or null for none. */
  headingBefore?: (row: R, index: number) => string | null;
}

/**
 * The table of notes (WP-7.6, shared since WP-5.12): a title column, then one column per
 * property, a sortable heading over each, and cells that turn into a field when clicked.
 *
 * It holds no data and decides nothing about it. A View hands it the rows its query found and
 * the Outliner hands it the Project's documents in Binder order; what a cell write does, and
 * what a click on a heading means, are theirs. The one thing it works out is the total under
 * a Words column, which is the same arithmetic whoever's rows they are.
 */
export function NoteTable<R extends TableRow>({
  prefix,
  columns,
  rows,
  sort,
  onSort,
  onRemoveColumn,
  onOpen,
  onSetCell,
  labelOf = columnLabel,
  canEdit = (key, values) => isEditable(key, values),
  format = (key, values) => cellText(key, values),
  renderCell,
  rowProps,
  headingBefore,
}: Props<R>) {
  const [editing, setEditing] = useState<{ path: string; key: string } | null>(null);
  const wordsAt = columns.findIndex((c) => isNumeric(c));
  const totalWords =
    wordsAt === -1 ? null : rows.reduce((sum, r) => sum + (Number(r.cells[wordsAt]?.[0]) || 0), 0);

  // The direction is a fact about the column, so it is the header cell that states it.
  const ariaSort = (key: string) =>
    sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined;

  const sortButton = (key: string) => (
    <button
      type="button"
      className={styles.sort}
      onClick={() => onSort(key)}
      data-sorted={sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined}
      data-testid={`${prefix}-sort-${key}`}
    >
      {labelOf(key)}
      {sort.key === key ? (
        <span className={sort.descending ? styles.arrowDown : styles.arrowUp} aria-hidden="true" />
      ) : null}
    </button>
  );

  return (
    <div className={styles.scroller}>
      <table className={styles.table} data-testid={`${prefix}-table`}>
        <thead>
          <tr>
            <th scope="col" aria-sort={ariaSort("title")}>
              {sortButton("title")}
            </th>
            {columns.map((key) => (
              <th
                key={key}
                scope="col"
                aria-sort={ariaSort(key)}
                data-numeric={isNumeric(key) ? "" : undefined}
              >
                <span className={styles.heading}>
                  {sortButton(key)}
                  {onRemoveColumn ? (
                    <button
                      type="button"
                      className={styles.removeColumn}
                      onClick={() => onRemoveColumn(key)}
                      aria-label={`Remove the ${labelOf(key)} column`}
                      data-testid={`${prefix}-remove-${key}`}
                    >
                      <Icon name="close" size={11} />
                    </button>
                  ) : null}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.flatMap((row, at) => {
            const heading = headingBefore?.(row, at) ?? null;
            const out: ReactNode[] = [];
            if (heading !== null) {
              out.push(
                <tr key={`part:${row.path}`} className={styles.part} data-testid={`${prefix}-part`}>
                  <th scope="colgroup" colSpan={columns.length + 1}>
                    {heading}
                  </th>
                </tr>,
              );
            }
            out.push(
              <tr
                key={row.path}
                {...rowProps?.(row)}
                data-testid={`${prefix}-row`}
                data-path={row.path}
              >
                <th scope="row">
                  {onOpen ? (
                    <button
                      type="button"
                      className={styles.open}
                      onClick={() => onOpen(row)}
                      title={row.path}
                      data-testid={`${prefix}-open`}
                    >
                      {row.title}
                    </button>
                  ) : (
                    <span className={styles.title} title={row.path} data-testid={`${prefix}-title`}>
                      {row.title}
                    </span>
                  )}
                </th>
                {columns.map((key, i) => {
                  const values = row.cells[i] ?? [];
                  const here = editing?.path === row.path && editing.key === key;
                  const custom = renderCell?.(row, key, values);
                  const can = canEdit(key, values, row);
                  return (
                    <td
                      key={key}
                      data-numeric={isNumeric(key) ? "" : undefined}
                      data-key={key}
                      data-testid={`${prefix}-cell`}
                    >
                      {custom !== undefined ? (
                        custom
                      ) : here ? (
                        <input
                          className={styles.cellInput}
                          defaultValue={values[0] ?? ""}
                          // biome-ignore lint/a11y/noAutofocus: the field replaces the cell that was clicked
                          autoFocus
                          aria-label={`${labelOf(key)} of ${row.title}`}
                          onBlur={(e) => {
                            setEditing(null);
                            const value = e.target.value.trim();
                            if (value !== (values[0] ?? "")) onSetCell(row, key, value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") {
                              // Leave without the blur handler seeing a change.
                              e.currentTarget.value = values[0] ?? "";
                              e.currentTarget.blur();
                            }
                          }}
                          data-testid={`${prefix}-cell-input`}
                        />
                      ) : can ? (
                        <button
                          type="button"
                          className={styles.cell}
                          onClick={() => setEditing({ path: row.path, key })}
                        >
                          {format(key, values, row)}
                        </button>
                      ) : (
                        <span
                          className={styles.fixed}
                          title={
                            values.length > 1 ? "Several values — edit them in the note" : undefined
                          }
                        >
                          {format(key, values, row)}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>,
            );
            return out;
          })}
        </tbody>
        {totalWords !== null ? (
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              {columns.map((key, i) => (
                <td key={key} data-numeric={isNumeric(key) ? "" : undefined}>
                  {i === wordsAt ? (
                    <span data-testid={`${prefix}-total`}>
                      {totalWords.toLocaleString("en-AU")}
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
