import { useProjectStore } from "@/features/project/store";
import type { Project } from "@/ipc";
import { partSummary } from "./bodies";
import styles from "./bodies.module.css";
import { noteRef } from "./selection";
import { useDeskStore } from "./store";

/**
 * The Context panel for a selected part (WP-5.12): how much is in it, how far along its
 * documents are, whether a compile takes it, and the documents themselves.
 */
export function PartBody({ project, rel }: { project: Project; rel: string }) {
  const include = useProjectStore((s) => s.include);
  const select = useDeskStore((s) => s.select);
  const part = partSummary(project, rel);

  if (!part) {
    return (
      <div className={styles.body} data-testid="part-body">
        <header className={styles.head}>
          <h2 className={styles.title}>{rel}</h2>
          <p className={styles.sub}>This part is no longer in the Project.</p>
        </header>
      </div>
    );
  }

  const count = part.documents.length;
  return (
    <div className={styles.body} data-testid="part-body">
      <header className={styles.head}>
        <h2 className={styles.title}>{part.item.name}</h2>
        <p className={styles.sub}>
          A part · {count} {count === 1 ? "document" : "documents"} ·{" "}
          {part.words.toLocaleString("en-AU")} {part.words === 1 ? "word" : "words"}
        </p>
      </header>

      <section className={styles.group}>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={part.item.include}
            onChange={() => void include(rel, !part.item.include)}
            data-testid="part-include"
          />
          In the compile
        </label>
      </section>

      {part.statuses.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.heading}>By status</h3>
          <ul className={styles.rows} data-testid="part-statuses">
            {part.statuses.map((s) => (
              <li key={s.status || "none"} className={styles.row}>
                <span className={styles.rowName}>{s.status || "No status"}</span>
                <span className={styles.rowValue}>{s.documents}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={styles.group}>
        <h3 className={styles.heading}>Documents</h3>
        {count === 0 ? (
          <p className={styles.meta}>Nothing in this part yet.</p>
        ) : (
          <ul className={styles.rows} data-testid="part-documents">
            {part.documents.map((d) => (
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
    </div>
  );
}
