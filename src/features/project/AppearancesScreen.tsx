import { useEffect, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { selectable } from "@/features/desk/pick";
import { noteRef, partRef } from "@/features/desk/selection";
import { useDeskStore } from "@/features/desk/store";
import { useTabsStore } from "@/features/tabs/store";
import styles from "./AppearancesScreen.module.css";
import {
  foldAppearances,
  groupByType,
  headingFor,
  type ManuscriptColumn,
  nameFor,
  summaryOf,
  weightOf,
} from "./appearances";
import { useProjectStore } from "./store";
import { columnsOf } from "./threads";

/** The Types a bible starts with, offered as buttons whether or not any note has one yet. */
const STARTING = ["character", "place", "faction", "item"];

/**
 * Appearances (WP-5.9): the story bible's notes down the side, the manuscript across the top,
 * and a dot wherever the one names the other. Nothing here is recorded anywhere — the counts
 * are read from the documents' own text each time — so there is nothing to keep up to date
 * and nothing that can be wrong about a scene that has since been rewritten.
 *
 * A cast is added here without leaving: "+ Character" opens a name field, Enter makes the
 * note and its row and leaves the field ready for the next name. Making a note does not open
 * it.
 *
 * A lens of the Desk (WP-5.12): a row's name selects that bible note, a column's heading
 * selects that part (or, where the documents are in no part, the first of them), and a
 * double-click on either opens on the Page. The selected note's row and the selected
 * document's column are tinted, so the two cross where the one names the other.
 */
export function AppearancesScreen() {
  const project = useProjectStore((s) => s.project);
  const rows = useProjectStore((s) => s.appearances);
  const load = useProjectStore((s) => s.loadAppearances);
  const create = useProjectStore((s) => s.newBibleNote);
  const open = useTabsStore((s) => s.open);
  const selection = useDeskStore((s) => s.selection);
  const [naming, setNaming] = useState<string | null>(null);

  // The Binder changing is the manuscript changing: read it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the Project object is the signal
  useEffect(() => {
    void load();
  }, [project, load]);

  if (!project) return null;

  const columns: ManuscriptColumn[] = columnsOf(project).map((c) => ({
    name: c.name,
    documents: c.documents.map((d) => d.path),
  }));
  const firstOf = columnsOf(project).map((c) => c.documents[0]?.path ?? null);
  // What a column's heading stands for, and whether anything selected is in the column.
  const heads = columnsOf(project).map((c) => {
    const first = c.documents[0]?.path;
    const ref = c.part ? partRef(c.part.rel) : first ? noteRef(first) : null;
    const lit =
      (ref !== null && selection.includes(ref)) ||
      c.documents.some((d) => selection.includes(noteRef(d.path)));
    return { ref, lit };
  });
  const groups = groupByType(foldAppearances(rows ?? [], columns));
  const types = [...new Set([...STARTING, ...groups.map((g) => g.type).filter(Boolean)])];

  return (
    <div className={styles.screen} data-testid="appearances">
      <div className={styles.toolbar}>
        {types.map((type) => (
          <button
            key={type}
            type="button"
            className={styles.add}
            aria-pressed={naming === type}
            onClick={() => setNaming(type)}
            data-testid={`bible-new-${type}`}
          >
            <Icon name="plus" size={13} />
            {nameFor(type)}
          </button>
        ))}
        {naming ? (
          <InlineField
            // A field per Type: choosing another while one is open starts that one afresh.
            key={naming}
            keepOpen
            placeholder={`Name of the ${naming}`}
            label={`Name of the ${naming}`}
            testId="bible-new-name"
            className={styles.nameField}
            onCommit={async (name) => {
              await create(naming, name);
            }}
            onCancel={() => setNaming(null)}
          />
        ) : null}
      </div>

      {rows === null ? null : groups.length === 0 ? (
        <p className={styles.empty} data-testid="appearances-empty">
          The story bible is empty. Add a character, a place, a faction or an item, give it the
          names the manuscript uses — its title, and any <code>aliases</code> — and it will be found
          wherever the manuscript says them.
        </p>
      ) : (
        <div className={styles.scroller}>
          <table className={styles.grid} data-testid="appearances-grid">
            <thead>
              <tr>
                <th scope="col" className={styles.corner} />
                {columns.map((c, i) => (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard selects with the arrow keys (desk/commands)
                  <th
                    key={`${c.name}:${String(i)}`}
                    scope="col"
                    className={styles.column}
                    data-lit={heads[i]?.lit ? "" : undefined}
                    {...(heads[i]?.ref
                      ? selectable(heads[i].ref, selection.includes(heads[i].ref))
                      : {})}
                    onDoubleClick={() => {
                      const first = firstOf[i];
                      if (first) open(first);
                    }}
                  >
                    <button
                      type="button"
                      className={styles.columnButton}
                      title={`${c.name} — double-click to open its first document`}
                      disabled={!firstOf[i]}
                      data-testid="appearances-column"
                    >
                      {c.name}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.type} data-testid={`appearances-${group.type || "untyped"}`}>
                <tr>
                  <th scope="colgroup" colSpan={columns.length + 1} className={styles.type}>
                    {headingFor(group.type)}
                  </th>
                </tr>
                {group.lines.map((line) => {
                  const most = Math.max(...line.counts, 0);
                  const ref = noteRef(line.path);
                  const selected = selection.includes(ref);
                  return (
                    <tr
                      key={line.path}
                      data-testid="appearances-row"
                      data-path={line.path}
                      data-row-selected={selected ? "" : undefined}
                    >
                      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard selects with the arrow keys and opens with ⌘↩ (desk/commands) */}
                      <th
                        scope="row"
                        className={styles.who}
                        {...selectable(ref, selected)}
                        onDoubleClick={() => open(line.path)}
                      >
                        <button
                          type="button"
                          className={styles.name}
                          title={`${line.path} — double-click to open`}
                          aria-pressed={selected}
                        >
                          {line.title}
                        </button>
                        <span className={styles.summary} data-testid="appearances-summary">
                          {summaryOf(line, columns)}
                        </span>
                      </th>
                      {line.counts.map((count, i) => (
                        <td
                          key={`${columns[i]?.name ?? ""}:${String(i)}`}
                          className={styles.cell}
                          data-count={count}
                          data-lit={heads[i]?.lit ? "" : undefined}
                          title={
                            count > 0
                              ? `${line.title} — ${count} ${count === 1 ? "mention" : "mentions"} in ${columns[i]?.name ?? ""}`
                              : undefined
                          }
                        >
                          {count > 0 ? (
                            <span className={styles.dot} data-weight={weightOf(count, most)} />
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  );
}
