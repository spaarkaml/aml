import { type CSSProperties, useEffect, useRef, useState } from "react";
import styles from "./InlineField.module.css";

interface Props {
  /** What the field starts with — the present name, when it is a rename. Selected on arrival. */
  initial?: string | undefined;
  placeholder?: string | undefined;
  /** The accessible name: there is never a visible label beside a field that appears in place. */
  label: string;
  testId?: string | undefined;
  /**
   * After a name is committed the field empties and keeps the caret, ready for the next one:
   * ten things are ten names and ten Enters. It closes the ordinary ways — Escape, an empty
   * Enter, or leaving it — and `onCancel` is how it says so.
   */
  keepOpen?: boolean | undefined;
  /**
   * A name was given: trimmed, and never empty. When this returns a promise the next name is
   * not handed over until it has settled, so names typed quickly are still dealt with one at
   * a time and in the order they were typed.
   */
  onCommit: (name: string) => void | Promise<void>;
  /** The field is finished with and nothing more is coming from it: take it away. */
  onCancel: () => void;
  /** Sizing and placement from wherever it is put; the look is the field's own. */
  className?: string | undefined;
  style?: CSSProperties | undefined;
}

/**
 * The one field for naming a thing where it stands — a card, a part, a thread, a note being
 * renamed. Every surface used to roll its own, and each disagreed slightly about Escape and
 * about leaving the field; this is the agreement.
 *
 * **Enter** commits. **Escape** abandons. **Leaving the field** commits a name and abandons
 * an empty one, as Finder and Explorer do — so clicking away never loses what was typed, and
 * never makes a thing with no name.
 *
 * `onCommit` is called at most once per name, and without `keepOpen` at most once at all:
 * taking the field away is the caller's to do in `onCommit`. `onCancel` is called at most
 * once.
 */
export function InlineField({
  initial = "",
  placeholder,
  label,
  testId,
  keepOpen = false,
  onCommit,
  onCancel,
  className,
  style,
}: Props) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  // Set once the field has said its last word. An input that is unmounted while it has the
  // focus is sent a blur on its way out, and that must not commit a second time.
  const finished = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  // A name waiting its turn is handed to the caller as the caller is by then, not as it was
  // when Enter was pressed: what it closes over may have changed with the name before.
  const latest = useRef(onCommit);
  latest.current = onCommit;

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const hand = (name: string) => {
    // One at a time: a commit that creates a file has to see the one before it.
    queue.current = queue.current.then(() => latest.current(name)).catch(() => undefined);
  };

  const commit = (leaving: boolean) => {
    if (finished.current) return;
    const name = value.trim();
    if (!name) {
      finished.current = true;
      onCancel();
      return;
    }
    if (keepOpen && !leaving) {
      setValue("");
      hand(name);
      return;
    }
    finished.current = true;
    hand(name);
    // A field that stays open is only ever closed by `onCancel`; the last name went first.
    if (keepOpen) onCancel();
  };

  return (
    <input
      ref={ref}
      className={className ? `${styles.field} ${className}` : styles.field}
      style={style}
      value={value}
      placeholder={placeholder}
      aria-label={label}
      data-testid={testId}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => commit(true)}
      onKeyDown={(e) => {
        // Enter that chooses a candidate in an input method is not Enter on the field.
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          commit(false);
        } else if (e.key === "Escape") {
          e.preventDefault();
          // Escape here means "not this name" and nothing wider: whatever the field is
          // sitting in — a screen, a panel — has its own Escape and should not hear this one.
          e.stopPropagation();
          if (finished.current) return;
          finished.current = true;
          onCancel();
        }
      }}
    />
  );
}
