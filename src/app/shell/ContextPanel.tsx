import { ProjectSection, useNoteProject } from "@/features/context/ProjectSection";
import { DeskContext } from "@/features/desk/DeskContext";
import { useDeskShown } from "@/features/desk/shown";
import { GoalsSection } from "@/features/goals/GoalsSection";
import { GraphPanel } from "@/features/graph/GraphPanel";
import { BacklinksPanel } from "@/features/links/BacklinksPanel";
import { OutlinePanel } from "@/features/outline/OutlinePanel";
import { shownElsewhere } from "@/features/properties/owned";
import { PropertiesPanel } from "@/features/properties/PropertiesPanel";
import styles from "./shell.module.css";

/**
 * Right-hand panel. On the Page: everything about the open note that is not its text. On the
 * Desk: whatever is selected there, and with nothing selected the Project (WP-5.12).
 */
export function ContextPanel() {
  const desk = useDeskShown();
  return desk ? <DeskContext /> : <PageContext />;
}

function PageContext() {
  // Only a note that is in a Project has anything to say here, so most notes have no section.
  const inProject = useNoteProject();
  return (
    <div className={styles.context}>
      <details open className={styles.section} data-testid="context-outline">
        <summary className={styles.sectionTitle}>Outline</summary>
        <OutlinePanel />
      </details>
      {inProject ? (
        <details open className={styles.section} data-testid="context-project">
          <summary className={styles.sectionTitle}>Project</summary>
          <ProjectSection {...inProject} />
        </details>
      ) : null}
      <details open className={styles.section} data-testid="context-properties">
        <summary className={styles.sectionTitle}>Properties</summary>
        <PropertiesPanel owned={(fields, path) => shownElsewhere(fields, path, inProject)} />
      </details>
      <details open className={styles.section} data-testid="context-goals">
        <summary className={styles.sectionTitle}>Goals</summary>
        <GoalsSection project={inProject?.project ?? null} />
      </details>
      <details open className={styles.section} data-testid="context-backlinks">
        <summary className={styles.sectionTitle}>Backlinks</summary>
        <BacklinksPanel />
      </details>
      <details className={styles.section} data-testid="context-graph">
        <summary className={styles.sectionTitle}>Graph</summary>
        <GraphPanel />
      </details>
    </div>
  );
}
