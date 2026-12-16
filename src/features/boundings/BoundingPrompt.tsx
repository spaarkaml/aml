import { useState } from "react";
import { Icon } from "@/app/icons";
import { useEditorStore } from "@/features/editor/store";
import styles from "./BoundingPrompt.module.css";
import { useBoundingsStore } from "./store";

const DISMISSED_KEY = "aml.boundingPrompt.dismissed";
const MAX_DISMISSED = 500;

/** The notes this device has been told "not now" about. Per device, and never in the Folio. */
function dismissedPaths(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * A Template is not a note to be found, so it is the one thing never asked about. Every other
 * note is offered every Bounding — a chapter in a Project and a Daily note included — because a
 * Bounding is a theme a note has, not a place it is kept: nothing about where a note lives
 * says which Boundings it belongs to, or that it needs none (Bryce, 2026-12-16).
 */
export function isTemplate(path: string): boolean {
  return path.startsWith("_templates/");
}

/**
 * A note that belongs to no Bounding is a note you will not find again by any route except
 * remembering where you put it. This asks, once, at the top of the page — and only when there
 * is something to answer with: no Boundings yet means no prompt, because a question with no
 * answers is just noise.
 */
export function BoundingPrompt() {
  const path = useEditorStore((s) => s.path);
  const boundings = useBoundingsStore((s) => s.list);
  const add = useBoundingsStore((s) => s.add);
  const show = useBoundingsStore((s) => s.show);
  // "Not now" is remembered: a note dismissed once used to ask again every time it was opened.
  const [dismissed, setDismissed] = useState<string[]>(dismissedPaths);
  const dismiss = (note: string) => {
    const next = [note, ...dismissed.filter((p) => p !== note)].slice(0, MAX_DISMISSED);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: it is remembered for this sitting only */
    }
  };

  if (!path || boundings.length === 0) return null;
  if (dismissed.includes(path)) return null;
  if (isTemplate(path)) return null;
  if (boundings.some((b) => b.notes.includes(path))) return null;

  return (
    <section
      className={styles.bar}
      aria-label="Add this note to a Bounding"
      data-testid="bounding-prompt"
    >
      <span className={styles.label}>Add to</span>
      <ul className={styles.chips}>
        {boundings.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              className={styles.chip}
              style={{ "--chip": b.colour } as React.CSSProperties}
              onClick={() => void add(b.id)}
              title={`Add this note to ${b.name}`}
              data-testid={`bounding-prompt-${b.id}`}
            >
              <span className={styles.swatch} aria-hidden="true">
                {b.icon}
              </span>
              {b.name}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={styles.more}
        onClick={() => show()}
        title="Manage Boundings"
        aria-label="Manage Boundings"
      >
        <Icon name="plus" size={14} />
      </button>
      <button
        type="button"
        className={styles.close}
        onClick={() => dismiss(path)}
        title="Not now"
        aria-label="Dismiss"
      >
        <Icon name="close" size={13} />
      </button>
    </section>
  );
}
