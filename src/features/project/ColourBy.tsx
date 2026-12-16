import type { Project } from "@/ipc";
import styles from "./ColourBy.module.css";
import { colourScale, documentsOf } from "./project";
import { type ColourBy as By, useProjectStore } from "./store";

const COLOUR_BY: Array<{ id: By; label: string }> = [
  { id: "status", label: "Status" },
  { id: "label", label: "Label" },
  { id: "none", label: "None" },
];

/**
 * What the cards are tinted by, across the whole Project: the values, and a colour for each.
 * Worked out over every card at once, not one at a time, so no two values share a colour
 * while the palette lasts — a key with one colour against two words explains nothing.
 */
export function cardColours(project: Project | null, by: By): Map<string, string> {
  const values = new Set<string>();
  if (by !== "none") {
    for (const item of documentsOf(project)) {
      const value = (by === "label" ? item.label : item.status).trim();
      if (value) values.add(value);
    }
  }
  return colourScale(values);
}

/**
 * The Corkboard's own controls: what its cards are coloured by, and the key to the colours.
 * They sit in the path bar while the Corkboard is the lens (WP-5.12), so the centre is all
 * cards.
 */
export function ColourBy() {
  const project = useProjectStore((s) => s.project);
  const colourBy = useProjectStore((s) => s.colourBy);
  const setColourBy = useProjectStore((s) => s.setColourBy);
  const colours = cardColours(project, colourBy);

  return (
    <div className={styles.toolbar}>
      <span className={styles.label}>Colour by</span>
      <div className={styles.segmented}>
        {COLOUR_BY.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={colourBy === c.id}
            className={colourBy === c.id ? styles.segmentActive : styles.segment}
            onClick={() => setColourBy(c.id)}
            data-testid={`colour-by-${c.id}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {colours.size > 0 ? (
        <ul className={styles.key} data-testid="corkboard-key">
          {[...colours.keys()].sort().map((v) => (
            <li key={v}>
              <span className={styles.keyDot} style={{ background: colours.get(v) }} />
              {v}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
