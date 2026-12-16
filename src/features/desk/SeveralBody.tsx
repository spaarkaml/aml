import { useEffect, useId, useState } from "react";
import { valuesUsed } from "@/features/context/projectContext";
import { useProjectStore } from "@/features/project/store";
import { tidyThreads } from "@/features/project/threads";
import { useTypesStore } from "@/features/types/store";
import type { BinderItem, Project } from "@/ipc";
import { MIXED, type Shared, severalOf } from "./bodies";
import styles from "./bodies.module.css";
import type { Ref } from "./selection";
import { useDeskStore } from "./store";

/**
 * The Context panel for several things selected (WP-5.12): what they are, and the things
 * that can be said of — and set on — all of them at once.
 *
 * Status, Type and Threads are a card's, so they are about the *documents* in the
 * selection; a Thread or a part selected alongside is listed and left alone. A field whose
 * documents differ says Mixed and holds nothing: typing in it sets them all, leaving it
 * alone changes none.
 */
export function SeveralBody({ project, refs }: { project: Project; refs: Ref[] }) {
  const select = useDeskStore((s) => s.select);
  const clear = useDeskStore((s) => s.clear);
  const several = severalOf(project, refs);
  const documents = several.documents;
  const some = documents.length > 0;

  const setAll = async (key: "status" | "type", value: string) => {
    // One after another: each write answers with the whole Project, and two answers arriving
    // out of order would show the older.
    for (const d of documents) await useProjectStore.getState().cell(d.path, key, value);
  };

  const setThread = async (thread: string, on: boolean) => {
    for (const d of documents) {
      // Read again each time round: the Project in hand was replaced by the write before.
      const now = current(d) ?? d;
      const has = now.threads.includes(thread);
      if (has === on) continue;
      const next = on ? [...now.threads, thread] : now.threads.filter((t) => t !== thread);
      await useProjectStore.getState().noteThreads(d.path, tidyThreads(next));
    }
  };

  return (
    <div className={styles.body} data-testid="several-body">
      <header className={styles.head}>
        <h2 className={styles.title}>{several.rows.length} selected</h2>
        {some ? (
          <p className={styles.sub}>
            {documents.length} {documents.length === 1 ? "document" : "documents"} ·{" "}
            {several.words.toLocaleString("en-AU")} {several.words === 1 ? "word" : "words"}
          </p>
        ) : null}
      </header>

      <section className={styles.group}>
        <ul className={styles.rows} data-testid="several-list">
          {several.rows.map((row) => (
            <li key={row.ref}>
              <button
                type="button"
                className={styles.row}
                title={`Select only ${row.title}`}
                onClick={() => select(row.ref)}
              >
                <span className={styles.rowName}>{row.title}</span>
                <span className={styles.rowValue}>{row.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {some ? (
        <section className={styles.group}>
          <div className={styles.fields}>
            <SharedField
              label="Status"
              shared={several.status}
              options={valuesUsed(project, "status")}
              testId="several-status"
              onSet={(status) => void setAll("status", status)}
            />
            <SharedType shared={several.type} onSet={(type) => void setAll("type", type)} />
          </div>
        </section>
      ) : null}

      {some && several.threads.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.heading}>Threads</h3>
          <div className={styles.chips} data-testid="several-threads">
            {several.threads.map((thread) => (
              <button
                key={thread.name}
                type="button"
                className={styles.chip}
                aria-pressed={thread.on === "all" ? true : thread.on === "some" ? "mixed" : false}
                title={
                  thread.on === "all"
                    ? `Take all of them off ${thread.name}`
                    : `Put all of them on ${thread.name}`
                }
                // On some is not on: the first click finishes the job, the second undoes it.
                onClick={() => void setThread(thread.name, thread.on !== "all")}
              >
                {thread.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <div className={styles.foot}>
        <button type="button" className={styles.action} onClick={clear} data-testid="several-clear">
          Deselect
        </button>
      </div>
    </div>
  );
}

/** The document as the Project holds it now, rather than as it was when the panel drew. */
function current(item: BinderItem): BinderItem | undefined {
  return useProjectStore.getState().project?.binder.find((i) => i.path === item.path);
}

/** A field over several documents: their one value, or Mixed. Commits when it is left. */
function SharedField({
  label,
  shared,
  options,
  testId,
  onSet,
}: {
  label: string;
  shared: Shared;
  options: string[];
  testId: string;
  onSet: (value: string) => void;
}) {
  const [draft, setDraft] = useState(shared.value);
  const [touched, setTouched] = useState(false);
  const list = useId();
  // biome-ignore lint/correctness/useExhaustiveDependencies: what the documents hold is the signal
  useEffect(() => {
    setDraft(shared.value);
    setTouched(false);
  }, [shared.value, shared.mixed]);

  const commit = () => {
    // Left as it was found, a Mixed field changes nothing: clearing three statuses because
    // someone tabbed through the panel would be a poor surprise.
    if (!touched || (!shared.mixed && draft.trim() === shared.value)) return;
    onSet(draft);
  };

  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        className={styles.input}
        value={draft}
        placeholder={shared.mixed ? MIXED : undefined}
        list={list}
        data-mixed={shared.mixed ? "" : undefined}
        data-testid={testId}
        onChange={(e) => {
          setTouched(true);
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setTouched(false);
            setDraft(shared.value);
          }
        }}
      />
      <datalist id={list}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </label>
  );
}

/**
 * The Type of several documents: theirs if they agree, Mixed if not. A choice, so Mixed is a
 * disabled first option that nothing can pick — leaving it alone changes none of them.
 */
function SharedType({ shared, onSet }: { shared: Shared; onSet: (type: string) => void }) {
  const types = useTypesStore((s) => s.list);
  return (
    <label className={styles.field}>
      <span className={styles.label}>Type</span>
      <select
        className={styles.input}
        value={shared.mixed ? MIXED : shared.value}
        data-mixed={shared.mixed ? "" : undefined}
        data-testid="several-type"
        onChange={(e) => onSet(e.target.value)}
      >
        {shared.mixed ? (
          <option value={MIXED} disabled>
            {MIXED}
          </option>
        ) : null}
        <option value="">No type</option>
        {types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}
