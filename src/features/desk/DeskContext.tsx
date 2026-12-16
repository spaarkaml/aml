import shell from "@/app/shell/shell.module.css";
import { commandRegistry, formatShortcut } from "@/features/commands/registry";
import { ProjectSection } from "@/features/context/ProjectSection";
import { isBibleNote, positionOf } from "@/features/context/projectContext";
import { EditorSlot } from "@/features/editor/EditorSlot";
import { useEditorStore } from "@/features/editor/store";
import { GoalsSection } from "@/features/goals/GoalsSection";
import { BacklinksPanel } from "@/features/links/BacklinksPanel";
import { useProjectStore } from "@/features/project/store";
import { shownElsewhere } from "@/features/properties/owned";
import { PropertiesPanel } from "@/features/properties/PropertiesPanel";
import { useTabsStore } from "@/features/tabs/store";
import type { AppearanceRow, Project } from "@/ipc";
import { noteTitle } from "@/lib/paths";
import { subjectOf } from "./bodies";
import styles from "./bodies.module.css";
import { PartBody } from "./PartBody";
import { PlaceHere } from "./PlaceHere";
import { ProjectBody } from "./ProjectBody";
import { peekAtText } from "./peek";
import { SeveralBody } from "./SeveralBody";
import { useDeskStore } from "./store";
import { ThreadBody } from "./ThreadBody";
import { WhiteboardSubject } from "./WhiteboardSubject";

const NONE: AppearanceRow[] = [];

/**
 * The Context panel on the Desk (WP-5.12): whatever is selected, and with nothing selected
 * the Project. One panel that follows the selection is what lets every lens stay a lens —
 * none of them needs a way to edit a card's facts, because this is always beside them.
 */
export function DeskContext() {
  const project = useProjectStore((s) => s.project);
  const selection = useDeskStore((s) => s.selection);

  if (!project) {
    return (
      <div className={styles.body} data-testid="desk-context" data-subject="none">
        <p className={styles.meta}>
          Nothing to show yet. Choose a Project, and what you select in it is described here.
        </p>
      </div>
    );
  }

  const subject = subjectOf(selection);
  return (
    <div data-testid="desk-context" data-subject={subject.kind}>
      {subject.kind === "nothing" ? (
        <ProjectBody project={project} />
      ) : subject.kind === "note" ? (
        <NoteBody project={project} path={subject.path} />
      ) : subject.kind === "thread" ? (
        <ThreadBody project={project} name={subject.name} />
      ) : subject.kind === "part" ? (
        <PartBody project={project} rel={subject.rel} />
      ) : subject.kind === "several" ? (
        <SeveralBody project={project} refs={subject.refs} />
      ) : (
        <WhiteboardSubject project={project} subject={subject} />
      )}
    </div>
  );
}

/**
 * One Note selected. Its facts are edited through the editor, which is given the Note a
 * moment after it is selected (`sync.ts`); until then there is only its name to show. Then:
 * the section the Page shows for a note in a Project, and the rest of what the Page's panel
 * has, folded away.
 */
function NoteBody({ project, path }: { project: Project; path: string }) {
  const loaded = useEditorStore((s) => s.path === path);
  const conflict = useEditorStore((s) => s.path === path && s.conflict !== null);
  const appearances = useProjectStore((s) => s.appearances) ?? NONE;
  const item = project.binder.find((i) => i.path === path);
  const bible = isBibleNote(project, path);
  const known = bible || positionOf(project, path) !== null;
  const keys = commandRegistry.shortcutOf("desk.open");
  const peekKeys = commandRegistry.shortcutOf("desk.peek");
  // Peek puts the facts away and leaves the name and the text.
  const peek = useDeskStore((s) => s.peek);

  return (
    <div className={styles.body} data-testid="note-body" data-path={path}>
      <header className={styles.head}>
        <h2 className={styles.title} data-testid="note-body-title">
          {item?.name ?? noteTitle(path)}
        </h2>
        {known ? null : <p className={styles.sub}>Not one of this Project's documents.</p>}
      </header>

      <PlaceHere path={path} />

      {conflict ? (
        <p className={styles.notice} role="alert" data-testid="desk-conflict">
          This note changed on disk, so what you changed here has not been saved. Open it on the
          Page to choose which to keep.
        </p>
      ) : null}

      {loaded ? (
        <>
          {known && !peek ? (
            <ProjectSection project={project} appearances={appearances} desk />
          ) : null}
          {/* The one editor, compact (WP-5.12). It is moved here, not made here, so what was
              typed on the Page is still one undo history with what is typed in this. */}
          <section className={styles.text} data-testid="context-text" aria-label="Text">
            <h3 className={styles.heading}>Text</h3>
            <EditorSlot place="compact" />
          </section>
          {peek ? null : (
            <details className={shell.section} data-testid="context-properties">
              <summary className={shell.sectionTitle}>Properties</summary>
              <PropertiesPanel
                owned={(fields, open) => shownElsewhere(fields, open, { project })}
              />
            </details>
          )}
          {peek ? null : (
            <details className={shell.section} data-testid="context-goals">
              <summary className={shell.sectionTitle}>Goals</summary>
              <GoalsSection project={project} />
            </details>
          )}
          {peek ? null : (
            <details className={shell.section} data-testid="context-backlinks">
              <summary className={shell.sectionTitle}>Backlinks</summary>
              <BacklinksPanel />
            </details>
          )}
        </>
      ) : null}

      <div className={styles.foot}>
        {loaded ? (
          <button
            type="button"
            className={styles.action}
            aria-pressed={peek}
            onClick={() => peekAtText(!peek)}
            data-testid="desk-peek"
          >
            Peek
            {peekKeys ? <span className={styles.keys}>{formatShortcut(peekKeys)}</span> : null}
          </button>
        ) : null}
        <button
          type="button"
          className={`${styles.action} ${styles.primary}`}
          onClick={() => useTabsStore.getState().open(path)}
          data-testid="desk-open"
        >
          Open on the Page
          {keys ? <span className={styles.keys}>{formatShortcut(keys)}</span> : null}
        </button>
      </div>
    </div>
  );
}
