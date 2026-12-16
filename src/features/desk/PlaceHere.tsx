import { useProjectStore } from "@/features/project/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import styles from "./bodies.module.css";
import { ensureWhiteboard } from "./capture";
import { lensFor } from "./lenses";
import { useDeskStore } from "./store";

/**
 * "This Note is not on the Whiteboard", with the one thing to do about it (WP-5.12 A): put
 * its card there. Only while the Whiteboard is the lens — in the others a Note not being on
 * it is nothing to say.
 */
export function PlaceHere({ path }: { path: string }) {
  const project = useProjectStore((s) => s.project);
  const stored = useDeskStore((s) => s.lens);
  const placed = useWhiteboardStore(
    (s) =>
      s.project !== null &&
      s.doc.nodes.some((n) => n.ref !== undefined && `${s.project}/${n.ref}` === path),
  );
  if (!project || lensFor(project, stored)?.id !== "whiteboard" || placed) return null;

  return (
    <div className={styles.group} data-testid="place-here">
      <p className={styles.meta}>This Note has no card on this Whiteboard.</p>
      <button
        type="button"
        className={styles.action}
        onClick={async () => {
          if (await ensureWhiteboard(project.path)) useWhiteboardStore.getState().placeNote(path);
        }}
        data-testid="place-here-button"
      >
        Place it here
      </button>
    </div>
  );
}
