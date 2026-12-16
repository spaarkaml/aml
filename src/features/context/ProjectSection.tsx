import { useEffect, useState } from "react";
import { Icon } from "@/app/icons";
import { noteRef } from "@/features/desk/selection";
import { useDeskStore } from "@/features/desk/store";
import { useEditorStore } from "@/features/editor/store";
import { useFolioStore } from "@/features/folio/store";
import { showOn } from "@/features/navigation/screens";
import { useProjectStore } from "@/features/project/store";
import { currentYaml, setProperty } from "@/features/properties/edit";
import { parseFields } from "@/features/properties/frontmatter";
import { useTabsStore } from "@/features/tabs/store";
import { useTypesStore } from "@/features/types/store";
import { type AppearanceRow, commands, type Project } from "@/ipc";
import styles from "./ProjectSection.module.css";
import { documentsNaming, isBibleNote, namedIn, positionOf, valuesUsed } from "./projectContext";

/** What the open note's Project is, and what its story bible finds in the manuscript. */
export interface NoteProject {
  project: Project;
  appearances: AppearanceRow[];
}

/**
 * The Project the open note belongs to, with the story bible's appearances. Null while the
 * note is in no Project — most notes are not, and the section is then not shown at all.
 */
export function useNoteProject(): NoteProject | null {
  const path = useEditorStore((s) => s.path);
  // A save moves the mtime, and the tree changes when notes come and go: either can change
  // what the Project says about this note.
  const mtime = useEditorStore((s) => s.mtime);
  const tree = useFolioStore((s) => s.tree);
  const entered = useProjectStore((s) => s.project);
  const [found, setFound] = useState<NoteProject | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: mtime, tree and entered are the signals to read again
  useEffect(() => {
    let stale = false;
    if (!path) {
      setFound(null);
      return;
    }
    void (async () => {
      const owner = await commands.projectOfNote(path);
      if (stale) return;
      if (owner.status !== "ok" || !owner.data) {
        setFound(null);
        return;
      }
      const read = await commands.projectRead(owner.data);
      if (stale || read.status !== "ok") return;
      const seen = read.data.bible ? await commands.projectAppearances(owner.data) : null;
      if (stale) return;
      setFound({
        project: read.data,
        appearances: seen?.status === "ok" ? seen.data.rows : [],
      });
    })();
    return () => {
      stale = true;
    };
  }, [path, mtime, tree, entered]);

  return found && path?.startsWith(`${found.project.path}/`) ? found : null;
}

/** Reads one front-matter key of the open note as text, and as a list. */
function useProperty(key: string): { text: string; list: string[] } {
  // Subscribing to the document is what makes this follow the Properties panel and undo.
  useEditorStore((s) => s.doc);
  const value = parseFields(currentYaml()).find((f) => f.key === key)?.value;
  if (Array.isArray(value)) return { text: value.join(", "), list: value.map(String) };
  if (value === null || value === undefined) return { text: "", list: [] };
  return { text: String(value), list: String(value) ? [String(value)] : [] };
}

/**
 * Sets one of the open note's card fields. Always through the editor (`properties/edit`) —
 * one undo step, one writer. When the note is a document of the Project being worked in, it
 * goes by way of the Project's store, which takes that same path and also shows the change
 * on the card, the lane and the Binder's row at once rather than when the index hears of it.
 */
function setCard(path: string, key: "synopsis" | "status" | "type", value: string): void {
  const project = useProjectStore.getState();
  if (project.current && path.startsWith(`${project.current}/`)) {
    void project.cell(path, key, value);
  } else setProperty(key, value);
}

/** The same, for the threads a document is on. */
function setThreads(path: string, threads: string[]): void {
  const project = useProjectStore.getState();
  if (project.current && path.startsWith(`${project.current}/`)) {
    void project.noteThreads(path, threads);
  } else setProperty("threads", threads);
}

/**
 * The open note's Type: a choice among the Types the Folio has, written as `type:` exactly as
 * the Properties panel's picker writes it. A note with none shows none — it is the ordinary
 * case, and no Type is guessed for it.
 */
function TypeField({ path }: { path: string }) {
  const { text } = useProperty("type");
  const types = useTypesStore((s) => s.list);
  const known = useTypesStore((s) => s.find)(text);
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor="project-context-type">
        Type
      </label>
      <select
        id="project-context-type"
        className={styles.input}
        value={known?.id ?? text}
        data-testid="project-context-type"
        onChange={(e) => setCard(path, "type", e.target.value)}
      >
        <option value="">No type</option>
        {text && !known ? <option value={text}>{text}</option> : null}
        {types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A field that commits when you leave it, so every keystroke is not a write to the note. */
function Field({
  path,
  name,
  label,
  options,
  multiline,
}: {
  path: string;
  name: "synopsis" | "status";
  label: string;
  options?: string[];
  multiline?: boolean;
}) {
  const { text } = useProperty(name);
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const commit = () => {
    if (draft.trim() !== text) setCard(path, name, draft);
  };
  const id = `project-context-${name}`;
  const shared = {
    id,
    value: draft,
    onBlur: commit,
    "data-testid": id,
  };
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          {...shared}
          className={styles.area}
          rows={2}
          onChange={(e) => setDraft(e.target.value)}
        />
      ) : (
        <>
          <input
            {...shared}
            className={styles.input}
            list={options ? `${id}-values` : undefined}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          {options ? (
            <datalist id={`${id}-values`}>
              {options.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * The open note as its Project sees it (WP-5.11): where it sits in the book, its card, the
 * threads it is on and who is in it — or, for a story-bible note, where it turns up. Each of
 * those lived on a screen of its own, which meant leaving the page to learn or change any of
 * them. Here they are beside the text, and one click from the screen that shows the rest.
 *
 * On the Desk (WP-5.12) this is the body of the Context panel for the selected Note — the
 * same section, about the Note the editor holds. There the lenses are already beside it, so
 * the ways to them are left out, and going to another document or to someone named in this
 * one *selects* it: on the Desk, looking is selecting and nothing opens until it is asked to.
 */
export function ProjectSection({ project, appearances, desk }: NoteProject & { desk?: boolean }) {
  const path = useEditorStore((s) => s.path);
  const openTab = useTabsStore((s) => s.open);
  const threads = useProperty("threads").list;
  if (!path) return null;
  const open = desk ? (to: string) => useDeskStore.getState().select(noteRef(to)) : openTab;

  const jump = (screen: "corkboard" | "threads" | "appearances", label: string) => (
    <button
      type="button"
      className={styles.jump}
      onClick={() => void showOn(project.path, screen, path)}
      data-testid={`project-context-${screen}`}
    >
      {label}
    </button>
  );

  if (isBibleNote(project, path)) {
    const row = appearances.find((r) => r.path === path);
    const where = documentsNaming(project, row);
    const total = project.binder.filter((i) => i.kind === "note").length;
    return (
      <div className={styles.section} data-testid="project-context">
        <p className={styles.where}>
          <span className={styles.project}>{project.title}</span> · story bible
        </p>
        <p className={styles.note} data-testid="project-context-seen">
          {where.length === 0
            ? "Not named in the manuscript yet."
            : `Named in ${where.length} of ${total} ${total === 1 ? "document" : "documents"}`}
        </p>
        {/* Backlinks, below, counts by another rule; each says whose answer it is (WP-5.13). */}
        <p className={styles.note} data-testid="project-context-rule">
          The story bible reads the manuscript for this name and its aliases, spelled and
          capitalised as they are here.
        </p>
        {where.length > 0 ? (
          <ul className={styles.mentions} data-testid="project-context-documents">
            {where.map((m) => (
              <li key={m.path}>
                <button type="button" className={styles.mention} onClick={() => open(m.path)}>
                  <span className={styles.mentionName}>{m.title}</span>
                  <span className={styles.count}>{m.count}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {desk ? null : <div className={styles.jumps}>{jump("appearances", "Appearances")}</div>}
      </div>
    );
  }

  const position = positionOf(project, path);
  if (!position) return null;
  const named = namedIn(appearances, path);
  const toggle = (thread: string) =>
    setThreads(
      path,
      threads.includes(thread) ? threads.filter((t) => t !== thread) : [...threads, thread],
    );

  return (
    <div className={styles.section} data-testid="project-context">
      <div className={styles.head}>
        <p className={styles.where} data-testid="project-context-position">
          <span className={styles.project}>{project.title}</span>
          {position.part ? ` · ${position.part}` : ""} · {position.index} of {position.total}
        </p>
        <button
          type="button"
          className={styles.step}
          disabled={!position.previous}
          onClick={() => position.previous && open(position.previous.path)}
          aria-label="Previous document"
          title={position.previous?.name}
          data-testid="project-context-previous"
        >
          <Icon name="chevronLeft" size={13} />
        </button>
        <button
          type="button"
          className={styles.step}
          disabled={!position.next}
          onClick={() => position.next && open(position.next.path)}
          aria-label="Next document"
          title={position.next?.name}
          data-testid="project-context-next"
        >
          <Icon name="chevronRight" size={13} />
        </button>
      </div>

      {/* Keyed by the note, so something half typed never follows you into another one. */}
      <Field key={`${path}:synopsis`} path={path} name="synopsis" label="Synopsis" multiline />
      <div className={styles.pair}>
        <Field
          key={`${path}:status`}
          path={path}
          name="status"
          label="Status"
          options={valuesUsed(project, "status")}
        />
        <TypeField key={`${path}:type`} path={path} />
      </div>

      {project.threads.length > 0 ? (
        <div className={styles.group}>
          <span className={styles.label}>Threads</span>
          <div className={styles.chips} data-testid="project-context-threads">
            {project.threads.map((thread) => (
              <button
                key={thread}
                type="button"
                className={styles.chip}
                aria-pressed={threads.includes(thread)}
                onClick={() => toggle(thread)}
              >
                {thread}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {named.length > 0 ? (
        <div className={styles.group}>
          <span className={styles.label}>From the story bible, named in this document</span>
          <ul className={styles.mentions} data-testid="project-context-named">
            {named.map((m) => (
              <li key={m.path}>
                <button type="button" className={styles.mention} onClick={() => open(m.path)}>
                  <span className={styles.mentionName}>{m.title}</span>
                  <span className={styles.count}>{m.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {desk ? null : (
        <div className={styles.jumps}>
          {jump("corkboard", "Corkboard")}
          {jump("threads", "Threads")}
          {project.bible ? jump("appearances", "Appearances") : null}
        </div>
      )}
    </div>
  );
}
