import { useEffect, useState } from "react";
import { todayIso } from "@/features/daily/dates";
import { daysLeft, describePace, fraction, pacePerDay } from "@/features/goals/goals";
import { ProgressRing } from "@/features/goals/ProgressRing";
import { colourScale, statsOf, statusesOf } from "@/features/project/project";
import { useProjectStore } from "@/features/project/store";
import { documentsOn } from "@/features/project/threads";
import { useStatsStore } from "@/features/stats/store";
import type { Project } from "@/ipc";
import { partShares } from "./bodies";
import styles from "./bodies.module.css";
import { partRef, threadRef } from "./selection";
import { useDeskStore } from "./store";

const figure = (n: number) => n.toLocaleString("en-AU");

/**
 * The Context panel with nothing selected (WP-5.12): the Project itself. This is where the
 * Project dashboard went (WP-5.8) — the same figures, the same goal read from and written to
 * the manifest, laid out for a column rather than a page, and beside the lens instead of in
 * place of it. A part or a Thread here selects it, so the panel is also a way in.
 */
export function ProjectBody({ project }: { project: Project }) {
  const select = useDeskStore((s) => s.select);
  const stats = statsOf(project);
  const shares = partShares(project);
  const statuses = statusesOf(project);
  // The same scale the Corkboard uses, so a status is the same colour in both.
  const colours = colourScale(statuses.map((s) => s.status));
  const today = todayIso();
  const goal = project.target ?? 0;
  const pace =
    goal > 0 && project.deadline
      ? pacePerDay({ target: goal, deadline: project.deadline }, stats.includedWords, today)
      : null;

  return (
    <div className={styles.body} data-testid="project-dashboard">
      <header className={styles.head}>
        <h2 className={styles.title}>{project.title}</h2>
        <p className={styles.sub}>
          Project · {figure(stats.documents)} {stats.documents === 1 ? "document" : "documents"}
          {stats.parts > 0
            ? ` in ${figure(stats.parts)} ${stats.parts === 1 ? "part" : "parts"}`
            : ""}
        </p>
      </header>

      <section className={styles.group}>
        <ul className={styles.figures} data-testid="project-figures">
          <Figure label="Words" value={figure(stats.words)} testId="project-words" />
          <Figure
            label="In the compile"
            value={figure(stats.includedWords)}
            testId="project-included"
          />
          <Figure label="Documents" value={figure(stats.documents)} testId="project-documents" />
          <Figure label="Parts" value={figure(stats.parts)} testId="project-parts" />
          {stats.excluded > 0 ? (
            <Figure label="Left out" value={figure(stats.excluded)} testId="project-excluded" />
          ) : null}
        </ul>
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Goal</h3>
        {goal > 0 ? (
          <div className={styles.goal} data-testid="project-goal">
            <ProgressRing
              done={stats.includedWords}
              goal={goal}
              size={32}
              label={`${Math.round(fraction(stats.includedWords, goal) * 100)}% of ${figure(goal)} words`}
            />
            <p className={styles.goalText}>
              <span className={styles.figureValue}>
                {figure(stats.includedWords)} of {figure(goal)}
              </span>
              <span className={styles.meta}>
                {describePace(pace) ??
                  (stats.includedWords >= goal
                    ? "Target met."
                    : `${figure(goal - stats.includedWords)} words to go`)}
                {project.deadline
                  ? ` · ${
                      daysLeft(project.deadline, today) === null
                        ? `${project.deadline} has been and gone`
                        : `due ${project.deadline}`
                    }`
                  : ""}
              </span>
            </p>
          </div>
        ) : (
          <p className={styles.meta}>
            No target yet. A Project's goal lives in its manifest, so it follows the book between
            machines.
          </p>
        )}
        <Goal project={project} />
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Where the words are</h3>
        {shares.length === 0 ? (
          <p className={styles.meta}>Nothing in the Binder yet.</p>
        ) : (
          <ul className={styles.rows} data-testid="project-parts-table">
            {shares.map((part) => {
              const inner = (
                <>
                  <span className={styles.rowName}>{part.name}</span>
                  <span className={styles.bar} aria-hidden="true">
                    <span className={styles.fill} style={{ width: `${part.share * 100}%` }} />
                  </span>
                  <span className={styles.rowValue}>{figure(part.words)}</span>
                </>
              );
              return (
                <li key={part.key} data-testid={`project-part-${part.rel ?? ""}`}>
                  {part.rel === null ? (
                    <span className={styles.row}>{inner}</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.row}
                      title={`Select ${part.name}`}
                      onClick={() => part.rel !== null && select(partRef(part.rel))}
                    >
                      {inner}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>By status</h3>
        {statuses.length === 0 ? (
          <p className={styles.meta}>No documents yet.</p>
        ) : (
          <ul className={styles.rows} data-testid="project-statuses">
            {statuses.map((s) => (
              <li
                key={s.status || "none"}
                className={styles.row}
                data-testid={`project-status-${s.status}`}
              >
                <span className={styles.dot} style={{ background: colours.get(s.status.trim()) }} />
                <span className={styles.rowName}>{s.status || "No status"}</span>
                <span className={styles.rowValue}>
                  {s.documents} {s.documents === 1 ? "document" : "documents"} · {figure(s.words)}{" "}
                  words
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {project.threads.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.heading}>Threads</h3>
          <div className={styles.chips} data-testid="project-threads">
            {project.threads.map((thread) => (
              <button
                key={thread}
                type="button"
                className={styles.chip}
                title={`Select ${thread}`}
                onClick={() => select(threadRef(thread))}
              >
                {thread} · {documentsOn(project, thread)}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Nothing is seeded: a Project has a story bible only once it is asked for (WP-5.9).
          Until it is, this says what one is. */}
      {project.bible ? null : (
        <section className={styles.group} data-testid="dashboard-bible">
          <h3 className={styles.heading}>Story bible</h3>
          <p className={styles.meta}>
            Characters, places, factions and items as notes beside the manuscript — and a lens that
            shows where each of them turns up in it, read from the text itself.
          </p>
          <div className={styles.foot}>
            <button
              type="button"
              className={styles.action}
              onClick={() => void useProjectStore.getState().addBible()}
              data-testid="bible-add"
            >
              Add a Story Bible
            </button>
          </div>
        </section>
      )}

      <div className={styles.foot}>
        <button
          type="button"
          className={styles.action}
          onClick={() => useStatsStore.getState().setOpen(true)}
        >
          Statistics…
        </button>
      </div>
    </div>
  );
}

function Figure({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <li className={styles.figure}>
      <span className={styles.figureValue} data-testid={testId}>
        {value}
      </span>
      <span className={styles.figureLabel}>{label}</span>
    </li>
  );
}

/** Title, target and deadline — the three things the manifest holds that you choose. */
function Goal({ project }: { project: Project }) {
  const save = useProjectStore((s) => s.save);
  const [title, setTitle] = useState(project.title);
  const [target, setTarget] = useState(project.target ? String(project.target) : "");
  const [deadline, setDeadline] = useState(project.deadline ?? "");

  useEffect(() => {
    setTitle(project.title);
    setTarget(project.target ? String(project.target) : "");
    setDeadline(project.deadline ?? "");
  }, [project.title, project.target, project.deadline]);

  return (
    <div className={styles.fields}>
      <label className={`${styles.field} ${styles.wide}`}>
        <span className={styles.label}>Title</span>
        <input
          className={styles.input}
          value={title}
          data-testid="project-title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== project.title && void save({ title })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Target words</span>
        <input
          className={styles.input}
          inputMode="numeric"
          value={target}
          placeholder="none"
          data-testid="project-target"
          onChange={(e) => setTarget(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={() => void save({ target: target ? Number(target) : null })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Deadline</span>
        <input
          className={styles.input}
          type="date"
          value={deadline}
          data-testid="project-deadline"
          onChange={(e) => setDeadline(e.target.value)}
          onBlur={() => void save({ deadline: deadline || null })}
        />
      </label>
    </div>
  );
}
