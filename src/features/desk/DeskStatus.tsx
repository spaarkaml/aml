import shell from "@/app/shell/shell.module.css";
import { ProgressRing } from "@/features/goals/ProgressRing";
import { showProject } from "@/features/navigation/screens";
import { useProjectStore } from "@/features/project/store";
import { describeProgress, describeSelection, progressOf } from "./bodies";
import styles from "./desk.module.css";
import { useDeskStore } from "./store";

/**
 * The start of the status bar on the Desk (WP-5.12). On the Page it counts the note; here it
 * is the Project that is being looked at, so it gives the Project's words against its target
 * and says what is selected.
 */
export function DeskStatus() {
  const project = useProjectStore((s) => s.project);
  const selection = useDeskStore((s) => s.selection);
  if (!project) return null;
  const progress = progressOf(project);

  return (
    <>
      <button
        type="button"
        className={shell.statusButton}
        onClick={() => void showProject()}
        title="The Project's goal and where its words are"
        data-testid="desk-progress"
      >
        {progress.target ? (
          <ProgressRing done={progress.words} goal={progress.target} size={12} />
        ) : null}
        {describeProgress(progress)}
      </button>
      <span className={styles.selected} data-testid="desk-selected">
        {describeSelection(project, selection)}
      </span>
    </>
  );
}
