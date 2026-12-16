import { useEffect, useState } from "react";
import { useProjectStore } from "@/features/project/store";
import { describeStats, shiftThread } from "@/features/project/threads";
import type { Project } from "@/ipc";
import { threadRun } from "./bodies";
import styles from "./bodies.module.css";
import { noteRef } from "./selection";
import { useDeskStore } from "./store";

/**
 * The Context panel for a selected Thread (WP-5.12): its name, where in the book it runs and
 * where it goes quiet, and the documents on it.
 *
 * A Thread is only a name in its documents' own front matter, so renaming it here is
 * renaming it in every one of them (`renameThread`) — which is said beside the field, since
 * a name typed into a side panel does not look like something that rewrites nine files.
 */
export function ThreadBody({ project, name }: { project: Project; name: string }) {
  const renameThread = useProjectStore((s) => s.renameThread);
  const setThreads = useProjectStore((s) => s.setThreads);
  const select = useDeskStore((s) => s.select);
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const run = threadRun(project, name);

  if (!run) {
    return (
      <div className={styles.body} data-testid="thread-body">
        <header className={styles.head}>
          <h2 className={styles.title}>{name}</h2>
          <p className={styles.sub}>This Thread is no longer in the Project.</p>
        </header>
      </div>
    );
  }

  const commit = () => {
    const next = draft.trim();
    // An empty name is not "remove": taking a Thread off its documents is asked for by name,
    // in the lane's own menu, and confirmed there.
    if (!next || next === name) setDraft(name);
    else void renameThread(name, next);
  };
  const up = shiftThread(project.threads, name, -1);
  const down = shiftThread(project.threads, name, 1);
  const on = run.documents.length;

  return (
    <div className={styles.body} data-testid="thread-body">
      <header className={styles.head}>
        <h2 className={styles.title}>{name}</h2>
        <p className={styles.sub}>
          A Thread · {on} of {run.total} {run.total === 1 ? "document" : "documents"}
        </p>
      </header>

      <section className={styles.group}>
        <label className={styles.field}>
          <span className={styles.label}>Name</span>
          <input
            className={styles.input}
            value={draft}
            data-testid="thread-rename"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setDraft(name);
                e.currentTarget.blur();
              }
            }}
          />
        </label>
        {on > 0 ? (
          <p className={styles.meta}>
            Renaming it renames it in {on === 1 ? "the document" : `all ${on} documents`} on it.
          </p>
        ) : null}
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Where it runs</h3>
        <ol className={styles.strip} data-testid="thread-strip">
          {run.strip.map((column) => (
            <li
              key={column.key}
              className={styles.mark}
              data-present={column.present ? "" : undefined}
              title={`${column.name}${column.present ? "" : " — not here"}`}
            />
          ))}
        </ol>
        <p className={styles.meta} data-testid="thread-run">
          {describeStats(run.stats)}
        </p>
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Documents on it</h3>
        {on === 0 ? (
          <p className={styles.meta}>
            None yet. Drag a card onto its lane, or tick it in a card's menu.
          </p>
        ) : (
          <ul className={styles.rows} data-testid="thread-documents">
            {run.documents.map((d) => (
              <li key={d.path}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => select(noteRef(d.path))}
                >
                  <span className={styles.rowName}>{d.name}</span>
                  <span className={styles.rowValue}>{d.words.toLocaleString("en-AU")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className={styles.foot}>
        <button
          type="button"
          className={styles.action}
          disabled={!up}
          onClick={() => up && void setThreads(up)}
          data-testid="thread-up"
        >
          Move lane up
        </button>
        <button
          type="button"
          className={styles.action}
          disabled={!down}
          onClick={() => down && void setThreads(down)}
          data-testid="thread-down"
        >
          Move lane down
        </button>
      </div>
    </div>
  );
}
