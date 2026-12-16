import { showProject } from "@/features/navigation/screens";
import { useProjectStore } from "@/features/project/store";
import { Crumb, HomeCrumb } from "@/features/tabs/Breadcrumb";
import styles from "./desk.module.css";
import { lensFor } from "./lenses";
import { useDeskStore } from "./store";

/**
 * The path bar on the Desk (WP-5.12): where you are — the Folio, the Project, the lens — and
 * then whatever controls the lens has of its own, so the centre is left to what it lays out.
 */
export function DeskBar() {
  const project = useProjectStore((s) => s.project);
  const stored = useDeskStore((s) => s.lens);
  const lens = lensFor(project, stored);

  return (
    <>
      <HomeCrumb current={false} />
      {project ? (
        <Crumb
          title="The Project: its goal, its words and its threads"
          onClick={() => void showProject()}
        >
          {project.title}
        </Crumb>
      ) : null}
      <Crumb>{lens?.label ?? "Desk"}</Crumb>
      {lens?.Controls ? (
        <div className={styles.controls}>
          <lens.Controls />
        </div>
      ) : null}
    </>
  );
}
