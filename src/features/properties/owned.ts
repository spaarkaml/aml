import { isBibleNote, positionOf } from "@/features/context/projectContext";
import { DEADLINE_KEY, noteGoal, TARGET_KEY } from "@/features/goals/goals";
import type { Project } from "@/ipc";
import type { Field } from "./frontmatter";

/**
 * The card of a document in a Project, which the Context panel's Project section edits.
 * `label` is not among them any more (WP-5.12): no section edits it, so a note that has one
 * shows it in Properties like any other key, where it can be read, changed or removed.
 */
const CARD_KEYS = ["synopsis", "status"] as const;
const THREADS_KEY = "threads";

/**
 * The front-matter keys of the open note that another section of the Context panel is
 * already editing (WP-5.13), so that Properties can leave them out: a property is edited in
 * one place. Each key is owned only while its editor is really there and can show the value —
 *
 * - the Project section has fields for a document in the Binder, not for a story-bible note,
 *   and its thread chips only when the Project has threads;
 * - Goals always has the target, and the date only once there is a target;
 * - a value Goals cannot read (`target_words: lots`, a deadline that is not a date) stays in
 *   Properties, because hiding it would leave nowhere to see or mend it.
 */
export function shownElsewhere(
  fields: Field[],
  path: string,
  inProject: { project: Project } | null,
): string[] {
  const keys: string[] = [];
  const project = inProject?.project;
  if (project && !isBibleNote(project, path) && positionOf(project, path)) {
    keys.push(...CARD_KEYS);
    if (project.threads.length > 0) keys.push(THREADS_KEY);
  }

  const written = (key: string) => {
    const value = fields.find((f) => f.key === key)?.value;
    return value !== undefined && value !== null && String(value).trim() !== "";
  };
  const goal = noteGoal(fields);
  if (goal || !written(TARGET_KEY)) keys.push(TARGET_KEY);
  if (goal && (goal.deadline || !written(DEADLINE_KEY))) keys.push(DEADLINE_KEY);
  return keys;
}
