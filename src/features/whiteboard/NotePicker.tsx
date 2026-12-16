import { useEffect, useMemo, useRef, useState } from "react";
import { useWhiteboardStore } from "./store";
import styles from "./Whiteboard.module.css";

/**
 * *Place a Note…* (WP-7.7): the Project's documents and story-bible Notes, to put one on the
 * Whiteboard as a card. It is the way in until a Note can be dragged here from the Browser.
 *
 * It stays open after a choice, as the name field does after a name: a scene's worth of
 * cards is a row of clicks. Escape, or pressing anywhere else, puts it away.
 */
export function NotePicker({ onClose }: { onClose: () => void }) {
  const facts = useWhiteboardStore((s) => s.facts);
  const doc = useWhiteboardStore((s) => s.doc);
  const project = useWhiteboardStore((s) => s.project);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  // Once, as it opens: whoever mounts it need not keep `onClose` the same from one render to
  // the next for the field to keep its caret.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    field.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close.current();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  const placed = useMemo(
    () => new Set(doc.nodes.flatMap((n) => (n.ref === undefined ? [] : [n.ref]))),
    [doc],
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...(facts ?? [])]
      .map(([rel, fact]) => ({ rel, ...fact }))
      .filter(
        (row) => !q || row.title.toLowerCase().includes(q) || row.rel.toLowerCase().includes(q),
      );
  }, [facts, query]);
  const documents = rows.filter((r) => !r.bible);
  const bible = rows.filter((r) => r.bible);

  const place = (rel: string) => {
    if (project) useWhiteboardStore.getState().placeNote(`${project}/${rel}`);
  };

  const list = (title: string, items: typeof rows) =>
    items.length === 0 ? null : (
      <>
        <div className={styles.pickerGroup}>{title}</div>
        {items.map((row) => (
          <button
            key={row.rel}
            type="button"
            className={styles.pickerRow}
            onClick={() => place(row.rel)}
            data-testid="whiteboard-pick"
            data-rel={row.rel}
          >
            <span className={styles.pickerTitle}>{row.title}</span>
            <span className={styles.pickerMeta}>
              {placed.has(row.rel) ? "On the Whiteboard" : row.meta}
            </span>
          </button>
        ))}
      </>
    );

  return (
    <div
      ref={root}
      className={styles.picker}
      role="dialog"
      aria-label="Place a Note"
      data-testid="whiteboard-picker"
      onKeyDown={(e) => {
        // Its keys are its own: nothing typed here is an idea on the Whiteboard behind it.
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
        if (e.key === "Enter" && e.target === field.current) {
          const first = rows[0];
          if (first) place(first.rel);
        }
      }}
    >
      <input
        ref={field}
        className={styles.pickerField}
        aria-label="Find a Note"
        placeholder="Find a Note in this Project"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        data-testid="whiteboard-picker-field"
      />
      <div className={styles.pickerRows}>
        {list("Documents", documents)}
        {list("Story bible", bible)}
        {rows.length === 0 ? (
          <p className={styles.pickerEmpty}>
            {facts === null
              ? "Open this Whiteboard's Project in the Binder to place its Notes."
              : "No Note here has that name."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
