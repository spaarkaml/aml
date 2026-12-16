import { commandRegistry, formatShortcut } from "@/features/commands/registry";
import { useProjectStore } from "@/features/project/store";
import styles from "./desk.module.css";
import { lensesFor, lensFor } from "./lenses";
import { useDeskStore } from "./store";

/**
 * Which lens the Desk is showing (WP-5.12). It sits in the top bar where the tabs are on the
 * Page — the same place for "which of these am I looking at" in both halves of the app — and
 * the same keys choose from it: ⌘1 is the first lens here, the first tab there.
 */
export function LensControl() {
  const project = useProjectStore((s) => s.project);
  const stored = useDeskStore((s) => s.lens);
  const setLens = useDeskStore((s) => s.setLens);
  const lenses = lensesFor(project);
  const shown = lensFor(project, stored);

  return (
    <div className={styles.lenses}>
      {lenses.length > 0 ? (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset draws a frame; this is one segmented control
        <div className={styles.segmented} role="group" aria-label="Lens" data-testid="lens-control">
          {lenses.map((lens, i) => {
            const keys = commandRegistry.shortcutOf(`tab.go.${i + 1}`);
            return (
              <button
                key={lens.id}
                type="button"
                className={styles.segment}
                aria-pressed={shown?.id === lens.id}
                onClick={() => setLens(lens.id)}
                title={keys ? `${lens.label} (${formatShortcut(keys)})` : lens.label}
                data-testid={`project-tab-${lens.id}`}
              >
                {lens.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
