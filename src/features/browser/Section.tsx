import type { ReactNode } from "react";
import { Icon } from "@/app/icons";
import styles from "./Section.module.css";
import { useSectionOpen, useSectionsStore } from "./sections";

interface Props {
  /** What it is remembered under, and its test ids. */
  id: string;
  title: string;
  /** A figure beside the title: how many things are in it. */
  count?: number | undefined;
  /** A control for the section as a whole, at the end of its heading (`+`, say). */
  action?: ReactNode;
  /** Shown whatever was remembered: a find is looking inside it. */
  forceOpen?: boolean | undefined;
  children: ReactNode;
}

/**
 * One fold of the Browser (WP-5.12): a heading that opens and closes what is under it. What
 * is under it stays mounted when it is closed — only hidden — because some of it has work to
 * do whether or not it is seen (the Binder's rename field is how a new note gets its name).
 */
export function Section({ id, title, count, action, forceOpen = false, children }: Props) {
  const remembered = useSectionOpen(id);
  const open = remembered || forceOpen;
  return (
    <section className={styles.section} data-testid={`browser-section-${id}`} data-open={open}>
      <div className={styles.head}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          onClick={() => useSectionsStore.getState().toggle(id)}
          data-testid={`browser-section-toggle-${id}`}
        >
          <Icon name={open ? "chevronDown" : "chevronRight"} size={11} />
          <span className={styles.title}>{title}</span>
          {count === undefined ? null : <span className={styles.count}>{count}</span>}
        </button>
        {action}
      </div>
      <div className={styles.body} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
