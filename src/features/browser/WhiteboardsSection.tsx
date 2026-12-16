import { useEffect } from "react";
import { Icon } from "@/app/icons";
import { useDeskStore } from "@/features/desk/store";
import { newWhiteboard, showWhiteboard } from "@/features/navigation/screens";
import { useProjectStore } from "@/features/project/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import styles from "./rows.module.css";
import { Section } from "./Section";

/**
 * The Project's Whiteboards (WP-5.12): each one, and *New Whiteboard…*. A row shows that
 * Whiteboard — what showing one is, is the Whiteboard's own (`whiteboard/store`), so this is
 * only the list and the two acts it already had. It stays open behind the other lenses, so a
 * row is marked only while its Whiteboard is the one on screen.
 */
export function WhiteboardsSection({ query = "" }: { query?: string }) {
  const project = useProjectStore((s) => s.project?.path ?? null);
  const list = useWhiteboardStore((s) => (s.listOf === project ? s.list : null));
  const open = useWhiteboardStore((s) => s.path);
  // The Whiteboard is also what a device that has never chosen a lens sees.
  const showing = useDeskStore((s) => s.lens === "whiteboard" || s.lens === "");

  // Read when the Project is entered, and again when a file is made or lost: one may also have
  // arrived from the other machine.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the open Whiteboard is the signal that a file was made or left
  useEffect(() => {
    if (project) void useWhiteboardStore.getState().refresh(project);
  }, [project, open]);

  if (!project) return null;
  const q = query.trim().toLowerCase();
  const shown = (list ?? []).filter((w) => !q || w.name.toLowerCase().includes(q));
  if (q && shown.length === 0) return null;

  return (
    <Section id="whiteboards" title="Whiteboards" count={list?.length} forceOpen={q !== ""}>
      {list === null ? null : shown.length === 0 ? (
        <p className={styles.empty}>Freeform canvases of ideas, Note cards and links.</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((w) => (
            <li key={w.path}>
              <button
                type="button"
                className={styles.row}
                aria-current={showing && open === w.path ? "true" : undefined}
                onClick={() => void showWhiteboard(w.path)}
                data-testid={`whiteboard-row-${w.name}`}
              >
                <Icon name="fit" size={13} className={styles.kind} />
                <span className={styles.name}>{w.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q ? null : (
        <button
          type="button"
          className={styles.add}
          onClick={() => void newWhiteboard(project)}
          data-testid="whiteboard-new"
        >
          New Whiteboard…
        </button>
      )}
    </Section>
  );
}
