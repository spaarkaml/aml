import { Icon } from "@/app/icons";
import { useViewsStore } from "@/features/views/store";
import styles from "./rows.module.css";
import { Section } from "./Section";

/**
 * The Folio's Views (WP-5.12): saved queries shown as tables. A View is not the Project's —
 * it can look across the whole Folio — but it is one click from the Project you are planning,
 * and it opens as it always has, in front of whichever Layout is showing.
 */
export function ViewsSection({ query = "" }: { query?: string }) {
  const list = useViewsStore((s) => s.list);
  const open = useViewsStore((s) => s.view?.id ?? null);

  const q = query.trim().toLowerCase();
  const shown = list.filter((v) => !q || v.name.toLowerCase().includes(q));
  if (q && shown.length === 0) return null;

  return (
    <Section id="views" title="Views" count={list.length} forceOpen={q !== ""}>
      {shown.length === 0 ? (
        <p className={styles.empty}>
          A View is a saved search shown as a table. Make one from the Overview.
        </p>
      ) : (
        <ul className={styles.list}>
          {shown.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                className={styles.row}
                aria-current={open === v.id ? "true" : undefined}
                onClick={() => void useViewsStore.getState().open(v.id)}
                data-testid={`view-row-${v.id}`}
              >
                <Icon name="search" size={13} className={styles.kind} />
                <span className={styles.name}>{v.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
