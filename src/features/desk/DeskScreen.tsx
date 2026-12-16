import { type MouseEvent, useEffect } from "react";
import { Icon } from "@/app/icons";
import { useProjectStore } from "@/features/project/store";
import { CaptureField } from "./CaptureField";
import styles from "./desk.module.css";
import { lensFor } from "./lenses";
import { revealSelection } from "./pick";
import { useDeskStore } from "./store";

/** A click on these is about the control, and never means "nothing". */
const NOT_EMPTY =
  '[data-ref], [data-diagram-panel], [data-desk-capture], button, input, textarea, select, a, label, summary, [role="menu"], [role="dialog"]';

/**
 * The Desk's centre (WP-5.12): one Project, laid out through a lens.
 *
 * It holds nothing of its own. The lens is whichever of `LENSES` the device last showed, the
 * selection is `desk/store`'s, and every lens draws "selected" from that — which is what
 * makes them one place seen three ways rather than three screens.
 */
export function DeskScreen() {
  const project = useProjectStore((s) => s.project);
  const loadAppearances = useProjectStore((s) => s.loadAppearances);
  const stored = useDeskStore((s) => s.lens);
  const lens = lensFor(project, stored);
  const lensId = lens?.id ?? null;

  // Who is named where is what the Context panel says about a document in every lens, so it
  // is read here. The Appearances lens reads it for itself, each time the Binder changes.
  useEffect(() => {
    if (project?.bible && lensId !== "appearances") void loadAppearances();
  }, [project, lensId, loadAppearances]);

  // A change of lens keeps what is selected, and shows where it is in the new one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the lens is the signal
  useEffect(() => {
    const frame = requestAnimationFrame(revealSelection);
    return () => cancelAnimationFrame(frame);
  }, [lensId]);

  if (!project || !lens) return <ChooseProject />;

  const onEmpty = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    // A menu drawn elsewhere in the document still bubbles here through React.
    if (!e.currentTarget.contains(target) || target.closest(NOT_EMPTY)) return;
    useDeskStore.getState().clear();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the empty centre lets go of the selection; Escape is the keyboard's way
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <div className={styles.desk} onClick={onEmpty} data-testid="desk">
      {/* The Whiteboard's canvas goes to the edges: it is the one lens that is not a page. */}
      <div className={styles.scroller} data-bleed={lens.id === "whiteboard" ? "" : undefined}>
        <div className={styles.lens} data-desk-lens={lens.id} data-testid="project-screen">
          <lens.Body />
        </div>
      </div>
      <CaptureField />
    </div>
  );
}

/**
 * The Desk with no Project: nothing entered, and the open note in none. The Desk is a
 * Project's, so there is nothing to lay out — only the Projects there are, to choose from.
 */
function ChooseProject() {
  const list = useProjectStore((s) => s.list);
  const enter = useProjectStore((s) => s.enter);
  const current = useProjectStore((s) => s.current);

  // Entered, and still being read: saying "choose a Project" for that moment would be wrong.
  if (current) return <div className={styles.desk} data-testid="desk" />;

  return (
    <div className={styles.desk} data-testid="desk">
      <div className={styles.choose} data-testid="desk-choose">
        <h1 className={styles.chooseTitle}>The Desk is where a Project is planned</h1>
        {list.length === 0 ? (
          <p className={styles.chooseNote}>
            There is no Project in this Folio yet. Make one from the Overview: a Project is a folder
            with a manifest — a book, a thesis — and the Desk lays it out as cards, threads and a
            story bible.
          </p>
        ) : (
          <>
            <p className={styles.chooseNote}>Choose one to lay out.</p>
            <ul className={styles.projects}>
              {list.map((p) => (
                <li key={p.path}>
                  <button
                    type="button"
                    className={styles.project}
                    onClick={() => void enter(p.path)}
                    data-testid={`desk-project-${p.path}`}
                  >
                    <Icon name="book" size={14} />
                    <span className={styles.projectName}>{p.name}</span>
                    <span className={styles.projectCount}>
                      {p.notes} {p.notes === 1 ? "note" : "notes"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
