import { useEffect } from "react";
import { Icon } from "@/app/icons";
import { selectable, useSelected } from "@/features/desk/pick";
import { noteRef } from "@/features/desk/selection";
import { groupByType, headingFor } from "@/features/project/appearances";
import { useProjectStore } from "@/features/project/store";
import { useTabsStore } from "@/features/tabs/store";
import { useTypesStore } from "@/features/types/store";
import { TypeBadge } from "@/features/types/TypeBadge";
import type { AppearanceRow } from "@/ipc";
import styles from "./rows.module.css";
import { Section } from "./Section";

/**
 * The Project's story bible, by Type (WP-5.12): every bible Note, with how many documents name
 * it. A row selects like a card does — its Context panel is the Note's, with its text — and a
 * double-click opens it. With no story bible there is one thing to offer, and it is the
 * action that makes one; nothing is seeded until it is asked for (WP-5.9).
 */
export function BibleSection({ query = "" }: { query?: string }) {
  const project = useProjectStore((s) => s.project);
  const rows = useProjectStore((s) => s.appearances);
  const loadAppearances = useProjectStore((s) => s.loadAppearances);
  const addBible = useProjectStore((s) => s.addBible);
  const bible = project?.bible ?? null;

  // Who is named where is what the counts say; it is read when there is a bible to ask about.
  useEffect(() => {
    if (bible && rows === null) void loadAppearances();
  }, [bible, rows, loadAppearances]);

  if (!project) return null;
  if (!bible) {
    if (query) return null;
    return (
      <Section id="bible" title="Story bible">
        <p className={styles.empty}>
          Characters, places, factions and items, and where each turns up in the book.
        </p>
        <button
          type="button"
          className={styles.add}
          onClick={() => void addBible()}
          data-testid="bible-add-browser"
        >
          Add a Story Bible
        </button>
      </Section>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !q || r.title.toLowerCase().includes(q));
  if (q && shown.length === 0) return null;
  // The same grouping the Appearances lens uses, without its columns: by Type, in the order
  // the bible starts with.
  const groups = groupByType(
    shown.map((r) => ({
      path: r.path,
      title: r.title,
      type: r.type,
      counts: [],
      present: 0,
      total: r.documents.length,
      lastSeen: null,
    })),
  );
  const byPath = new Map(shown.map((r) => [r.path, r]));

  return (
    <Section id="bible" title="Story bible" count={rows?.length} forceOpen={q !== ""}>
      {rows === null ? null : groups.length === 0 ? (
        <p className={styles.empty}>The story bible is empty.</p>
      ) : (
        groups.map((group) => (
          <div key={group.type} data-testid={`bible-group-${group.type || "untyped"}`}>
            <p className={styles.group}>{headingFor(group.type)}</p>
            <ul className={styles.list} data-desk-scope="">
              {group.lines.map((line) => {
                const row = byPath.get(line.path);
                return row ? <Row key={row.path} row={row} /> : null;
              })}
            </ul>
          </div>
        ))
      )}
    </Section>
  );
}

function Row({ row }: { row: AppearanceRow }) {
  const ref = noteRef(row.path);
  const selected = useSelected(ref);
  const type = useTypesStore((s) => s.ofNote(row.path));
  const named = row.documents.length;
  return (
    <li>
      <button
        type="button"
        className={styles.row}
        {...selectable(ref, selected)}
        onDoubleClick={() => useTabsStore.getState().open(row.path)}
        data-testid={`bible-row-${row.path}`}
        title={`Named in ${named} ${named === 1 ? "document" : "documents"}`}
      >
        {type ? <TypeBadge type={type} /> : <Icon name="file" size={13} className={styles.kind} />}
        <span className={styles.name}>{row.title}</span>
        <span className={styles.figure}>{named}</span>
      </button>
    </li>
  );
}
