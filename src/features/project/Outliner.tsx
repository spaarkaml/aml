import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { selectable } from "@/features/desk/pick";
import { noteRef } from "@/features/desk/selection";
import { useDeskStore } from "@/features/desk/store";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useTabsStore } from "@/features/tabs/store";
import { useTypesStore } from "@/features/types/store";
import { NoteTable } from "@/features/views/NoteTable";
import { BUILT_IN, cellText, columnLabel, isEditable } from "@/features/views/view";
import styles from "./Outliner.module.css";
import {
  DEFAULT_COLUMNS,
  IN_COMPILE,
  indexColumns,
  nextOutlineSort,
  type OutlineRow,
  outlineLabel,
  outlineRows,
  outlineSort,
  sortOutline,
} from "./outline";
import { useOutline, useOutlinerStore } from "./outlinerStore";
import { useProjectStore } from "./store";

/** How long the table waits after the Project changes before reading the index again. */
const RELOAD_MS = 600;

/**
 * The Outliner (WP-5.12): the Project's documents as a table, in Binder order, with the
 * parts as headings. It is the Corkboard's cards laid out as rows — the same documents, the
 * same selection, the same order — and the columns are the facts you would otherwise open each
 * card to read.
 *
 * It holds nothing. Title, synopsis, Type, status and words are the Binder's; *In compile* is
 * the Binder's tick; any other column is a front-matter key read from the index. A cell is
 * written the way the card's fields are: through the editor when the document is the Note in
 * the editor, so typing not yet saved is kept, and by Rust otherwise (`store.cell`).
 */
export function Outliner() {
  const project = useProjectStore((s) => s.project);
  const cell = useProjectStore((s) => s.cell);
  const include = useProjectStore((s) => s.include);
  const outline = useOutline();
  const extras = useOutlinerStore((s) => s.extras);
  const setColumns = useOutlinerStore((s) => s.setColumns);
  const setSort = useOutlinerStore((s) => s.setSort);
  const load = useOutlinerStore((s) => s.load);
  const selection = useDeskStore((s) => s.selection);
  const openTab = useTabsStore((s) => s.open);
  const types = useTypesStore((s) => s.list);

  // The index answers for the columns the Binder does not carry. It hears of an edit a moment
  // after it is made, so the Project changing — which is how every edit arrives — reads again,
  // once things have been quiet.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the Project and the columns are the signals
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), RELOAD_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [project, outline.columns, load]);

  if (!project) return null;

  const rows = sortOutline(
    outlineRows(project, outline.columns, extras),
    outline.columns,
    outline.sort,
  );
  if (rows.length === 0) {
    return (
      <div className={styles.outliner} data-testid="outliner">
        <p className={styles.empty}>No documents in this Project yet.</p>
      </div>
    );
  }
  const sorted = outline.sort !== "";

  const write = (row: OutlineRow, key: string, value: string) => {
    void cell(row.path, key, value);
    if (indexColumns([key]).length > 0) useOutlinerStore.getState().wrote(row.path, key, value);
  };

  return (
    <div className={styles.outliner} data-testid="outliner" data-sorted={sorted ? "" : undefined}>
      <NoteTable<OutlineRow>
        prefix="outliner"
        columns={outline.columns}
        rows={rows}
        sort={outlineSort(outline.sort)}
        onSort={(key) => setSort(nextOutlineSort(outline.sort, key))}
        onRemoveColumn={(key) => {
          setColumns(outline.columns.filter((c) => c !== key));
          if (outlineSort(outline.sort).key === key) setSort("");
        }}
        onSetCell={(row, key, value) => write(row, key, value)}
        labelOf={(key) => outlineLabel(key, columnLabel)}
        canEdit={(key, values) => isEditable(key, values)}
        format={(key, values) => cellText(key, values)}
        // Headings belong to Binder order: sorted, the rows are no longer in their parts.
        headingBefore={(row) => (sorted ? null : row.part)}
        rowProps={(row) => ({
          ...selectable(noteRef(row.path), selection.includes(noteRef(row.path))),
          // Opening is deliberate, as on a card: a click only selects.
          onDoubleClick: (e) => {
            if (!(e.target as Element).closest("input, select, textarea")) openTab(row.path);
          },
          "data-out": row.item.include ? undefined : "",
          "data-rel": row.rel,
        })}
        renderCell={(row, key) => {
          if (key === IN_COMPILE) {
            return (
              <input
                type="checkbox"
                className={styles.tick}
                checked={row.item.include}
                aria-label={`In compile: ${row.title}`}
                title={row.item.include ? "In the compile" : "Left out of the compile"}
                data-testid={`outliner-compile-${row.rel}`}
                onChange={() => void include(row.rel, !row.item.include)}
              />
            );
          }
          if (key === "type") {
            const known = types.find((t) => t.id === row.item.noteType);
            return (
              <select
                className={styles.type}
                value={row.item.noteType}
                aria-label={`Type of ${row.title}`}
                style={known ? { ["--type" as string]: known.colour } : undefined}
                data-testid={`outliner-type-${row.rel}`}
                onChange={(e) => write(row, "type", e.target.value)}
              >
                <option value="">No type</option>
                {row.item.noteType && !known ? (
                  <option value={row.item.noteType}>{row.item.noteType}</option>
                ) : null}
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            );
          }
          return undefined;
        }}
      />
    </div>
  );
}

/**
 * The Outliner's own controls, in the path bar (WP-5.12): add a column. Any key the
 * Project's documents use is offered, the Binder's own columns when they have been removed,
 * and the index's built-in ones. What is shown is remembered per device, per Project.
 */
export function OutlinerControls() {
  const outline = useOutline();
  const keys = useOutlinerStore((s) => s.keys);
  const setColumns = useOutlinerStore((s) => s.setColumns);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  const shown = new Set(outline.columns.map((c) => c.toLowerCase()));
  const offered = [...DEFAULT_COLUMNS, ...BUILT_IN, ...keys].filter(
    (k, i, all) => !shown.has(k.toLowerCase()) && all.indexOf(k) === i && k !== "title",
  );
  const items: MenuItem[] = offered.map((key) => ({
    label: outlineLabel(key, columnLabel),
    run: () => setColumns([...outline.columns, key]),
  }));

  return (
    <div className={styles.controls}>
      <button
        type="button"
        className={styles.add}
        disabled={offered.length === 0}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4 });
        }}
        data-testid="outliner-add-column"
      >
        <Icon name="plus" size={12} />
        Column
      </button>
      {outline.sort !== "" ? (
        <span className={styles.sorted} data-testid="outliner-sorted">
          Sorted — click the heading again for Binder order
        </span>
      ) : null}
      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  );
}
