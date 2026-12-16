import { useState } from "react";
import { useBoundingsStore } from "@/features/boundings/store";
import { captureToToday } from "@/features/daily/capture";
import { dayOfMonth, longDate, todayIso, weekdayShort, weekOf } from "@/features/daily/dates";
import { useDailyStore } from "@/features/daily/store";
import { useFolioStore } from "@/features/folio/store";
import { GraphCard } from "@/features/graph/GraphCard";
import { useLayoutStore } from "@/features/layout/store";
import { useProjectStore } from "@/features/project/store";
import { openNoteAt } from "@/features/quickopen/store";
import { useTabsStore } from "@/features/tabs/store";
import { useViewsStore } from "@/features/views/store";
import { baseName, parentDir } from "@/lib/paths";
import styles from "./Overview.module.css";

const RECENTS = 8;

/**
 * The Overview (ADR-011): where you land when nothing is open. Boundings and Projects as
 * clusters, the week you are in, and what you were last writing.
 */
export function Overview() {
  const folio = useFolioStore((s) => s.folio);
  const boundings = useBoundingsStore((s) => s.list);
  const projects = useProjectStore((s) => s.list);
  const enterProject = useProjectStore((s) => s.enter);
  const showBounding = useBoundingsStore((s) => s.show);
  const dates = useDailyStore((s) => s.dates);
  const openDaily = useDailyStore((s) => s.open);
  const recent = useTabsStore((s) => s.current().recents ?? []);
  const openPanel = useLayoutStore((s) => s.openPanel);
  const views = useViewsStore((s) => s.list);
  const openView = useViewsStore((s) => s.open);
  const createView = useViewsStore((s) => s.create);
  const today = todayIso();
  const week = weekOf(today);
  const has = new Set(dates);

  if (!folio) return null;

  return (
    <div className={styles.overview} data-testid="overview">
      <header className={styles.header}>
        <h1 className={styles.name}>{folio.name}</h1>
        <p className={styles.count}>
          {folio.noteCount.toLocaleString("en-AU")} {folio.noteCount === 1 ? "note" : "notes"}
        </p>
      </header>

      <Capture />

      <section className={styles.section}>
        <h2 className={styles.title}>This week</h2>
        <ul className={styles.week} data-testid="overview-week">
          {week.map((iso) => (
            <li key={iso}>
              <button
                type="button"
                className={iso === today ? styles.dayToday : styles.day}
                data-testid={`overview-day-${iso}`}
                data-has={has.has(iso) ? "" : undefined}
                aria-current={iso === today ? "date" : undefined}
                title={longDate(iso)}
                onClick={() => void openDaily(iso)}
              >
                <span className={styles.weekday}>{weekdayShort(iso)}</span>
                <span className={styles.number}>{dayOfMonth(iso)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section}>
        <h2 className={styles.title}>Boundings</h2>
        {boundings.length === 0 ? (
          <p className={styles.empty}>
            No Boundings yet — group your work (creative, academic, work, software) from the
            Boundings panel and it will cluster here.
          </p>
        ) : (
          <ul className={styles.tiles} data-testid="overview-boundings">
            {boundings.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  className={styles.tile}
                  style={{ borderColor: b.colour }}
                  onClick={() => showBounding(b.id)}
                  data-testid={`overview-bounding-${b.id}`}
                >
                  <span className={styles.tileIcon} style={{ background: b.colour }}>
                    {b.icon}
                  </span>
                  <span className={styles.tileName}>{b.name}</span>
                  <span className={styles.tileCount}>
                    {b.notes.length} {b.notes.length === 1 ? "note" : "notes"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.title}>Projects</h2>
        {projects.length === 0 ? (
          <p className={styles.empty}>
            A Project is a folder with a manifest — a book, a thesis — with its own Binder,
            Corkboard and goal. <NewProject />
          </p>
        ) : (
          <ul className={styles.tiles} data-testid="overview-projects">
            {projects.map((p) => (
              <li key={p.path}>
                <button
                  type="button"
                  className={styles.tile}
                  onClick={() => {
                    // Entering lands on the Desk, and it is the Desk's Browser that is opened:
                    // asked for before the Layout changed, it would be the Page's.
                    void enterProject(p.path).then(() => openPanel("left"));
                  }}
                  data-testid={`overview-project-${p.path}`}
                >
                  <span className={styles.tileName}>{p.name}</span>
                  <span className={styles.tileCount}>
                    {p.notes} {p.notes === 1 ? "note" : "notes"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {projects.length > 0 ? <NewProject /> : null}
      </section>

      <section className={styles.section}>
        <h2 className={styles.title}>Views</h2>
        {views.length === 0 ? (
          <p className={styles.empty}>
            A View is a saved search shown as a table — every character with their role, every
            chapter with its status — one row per note and a column for each property.{" "}
            <button
              type="button"
              className={styles.newProject}
              onClick={() => void createView()}
              data-testid="new-view"
            >
              New View…
            </button>
          </p>
        ) : (
          <>
            <ul className={styles.tiles} data-testid="overview-views">
              {views.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    className={styles.tile}
                    onClick={() => void openView(v.id)}
                    title={v.query}
                    data-testid={`overview-view-${v.id}`}
                  >
                    <span className={styles.tileName}>{v.name}</span>
                    <span className={styles.tileCount}>{v.query || "no query yet"}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={styles.newProject}
              onClick={() => void createView()}
              data-testid="new-view"
            >
              New View…
            </button>
          </>
        )}
      </section>

      {/* What you were last writing, and the shape of the whole Folio next to it. */}
      <div className={styles.pair} data-recent={recent.length > 0 ? "" : undefined}>
        {recent.length > 0 ? (
          <section className={styles.section}>
            <h2 className={styles.title}>Recent</h2>
            <ul className={styles.recent} data-testid="overview-recent">
              {recent.slice(0, RECENTS).map((path) => (
                <li key={path}>
                  <button
                    type="button"
                    className={styles.note}
                    onClick={() => openNoteAt(path, null)}
                  >
                    <span className={styles.noteName}>{baseName(path).replace(/\.md$/i, "")}</span>
                    <span className={styles.noteFolder}>{parentDir(path) || "/"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <GraphCard />
      </div>
    </div>
  );
}

/**
 * A thought, written down without going anywhere (WP-5.11): a line and Enter adds it to
 * today's note, and the field is ready for the next one.
 */
function Capture() {
  const [text, setText] = useState("");
  const [added, setAdded] = useState<{ path: string; count: number } | null>(null);
  const commit = async () => {
    const thought = text;
    if (!thought.trim()) return;
    setText("");
    const path = await captureToToday(thought);
    if (path) setAdded((a) => ({ path, count: (a?.count ?? 0) + 1 }));
    // Put back what could not be saved rather than losing it.
    else setText(thought);
  };
  return (
    <div className={styles.capture}>
      <input
        className={styles.captureField}
        value={text}
        placeholder="Capture a thought — Enter adds it to today's note"
        aria-label="Capture a thought"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
        }}
        data-testid="capture-input"
      />
      {added ? (
        <button
          type="button"
          className={styles.captured}
          onClick={() => openNoteAt(added.path, null)}
          data-testid="capture-done"
        >
          {added.count === 1 ? "Added to today's note" : `${added.count} added to today's note`}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Turning a folder into a Project is the whole of "New Project": the manifest joins the
 * files that are already there, and nothing moves (ADR-004).
 */
function NewProject() {
  const create = useProjectStore((s) => s.create);
  const folio = useFolioStore((s) => s.folio);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  if (!folio) return null;
  if (!naming)
    return (
      <button
        type="button"
        className={styles.newProject}
        onClick={() => setNaming(true)}
        data-testid="new-project"
      >
        New Project…
      </button>
    );
  const commit = () => {
    const clean = name.trim().replace(/[/\\]/g, "-");
    setNaming(false);
    setName("");
    if (clean) void create(clean);
  };
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: the field appears because the user asked for it
      autoFocus
      className={styles.newProjectField}
      value={name}
      placeholder="Name of the Project"
      aria-label="Name of the Project"
      data-testid="new-project-name"
      onChange={(e) => setName(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          setName("");
          setNaming(false);
        }
      }}
    />
  );
}
