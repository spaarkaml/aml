import { useEffect, useState } from "react";
import { Icon } from "@/app/icons";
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
 */
export function AppearancesScreen() {
  const project = useProjectStore((s) => s.project);
  const rows = useProjectStore((s) => s.appearances);
  const load = useProjectStore((s) => s.loadAppearances);
  const create = useProjectStore((s) => s.newBibleNote);
  const open = useTabsStore((s) => s.open);
  const [naming, setNaming] = useState<string | null>(null);

  // The Binder changing is the manuscript changing: read it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the Project object is the signal
  useEffect(() => {
    void load();
  }, [project, load]);

  if (!project) return null;

  const columns: ManuscriptColumn[] = columnsOf(project).map((c) => ({
    name: c.head.name,
    documents: c.documents.map((d) => d.path),
  }));
  const firstOf = columnsOf(project).map((c) => c.documents[0]?.path ?? null);
  const groups = groupByType(foldAppearances(rows ?? [], columns));
  const types = [...new Set([...STARTING, ...groups.map((g) => g.type).filter(Boolean)])];

  const commit = (type: string, raw: string) => {
    setNaming(null);
    const name = raw.trim().replace(/[/\\]/g, "-");
    if (name) void create(type, name);
  };

  return (
    <div className={styles.screen} data-testid="appearances">
      <div className={styles.toolbar}>
        {types.map((type) =>
          naming === type ? (
            <input
              key={type}
              // biome-ignore lint/a11y/noAutofocus: the field appears because the user asked for it
              autoFocus
              className={styles.nameField}
              placeholder={`Name of the ${type}`}
              aria-label={`Name of the ${type}`}
              onBlur={(e) => commit(type, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.currentTarget.value = "";
                  e.currentTarget.blur();
                }
              }}
              data-testid="bible-new-name"
            />
          ) : (
            <button
              key={type}
              type="button"
              className={styles.add}
              onClick={() => setNaming(type)}
              data-testid={`bible-new-${type}`}
            >
              <Icon name="plus" size={13} />
              {nameFor(type)}
            </button>
          ),
        )}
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
                  <th key={`${c.name}:${String(i)}`} scope="col" className={styles.column}>
                    <button
                      type="button"
                      className={styles.columnButton}
                      title={c.name}
                      disabled={!firstOf[i]}
                      onClick={() => {
                        const first = firstOf[i];
                        if (first) open(first);
                      }}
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
                  return (
                    <tr key={line.path} data-testid="appearances-row" data-path={line.path}>
                      <th scope="row" className={styles.who}>
                        <button
                          type="button"
                          className={styles.name}
                          onClick={() => open(line.path)}
                          title={line.path}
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
