import { useTypesStore } from "@/features/types/store";
import type { NoteType, Project } from "@/ipc";
import styles from "./ColourBy.module.css";
import { colourScale, documentsOf } from "./project";
import { type ColourBy as By, useProjectStore } from "./store";

const COLOUR_BY: Array<{ id: By; label: string }> = [
  { id: "type", label: "Type" },
  { id: "status", label: "Status" },
  { id: "none", label: "None" },
];

/** What a card is coloured by, as a value: its Type's id, or its Status as typed. */
export function colourValue(item: { status: string; noteType: string }, by: By): string {
  return (by === "type" ? item.noteType : by === "status" ? item.status : "").trim();
}

/**
 * What the cards are tinted by, across the whole Project: the values, and a colour for each.
 *
 * A Status has no colour of its own, so the values are given theirs over every card at once
 * — no two share a colour while the palette lasts, and a key with one colour against two
 * words explains nothing. A Type does have one, the one it has in the Browser, the Properties
 * panel and every other place a note is drawn (`.aml/types.yaml`), so that is the colour
 * here and there is no second scale to keep in step with it.
 */
export function cardColours(
  project: Project | null,
  by: By,
  types: NoteType[],
): Map<string, string> {
  if (by === "none") return new Map();
  if (by === "type") {
    const used = new Set(documentsOf(project).map((d) => colourValue(d, by)));
    return new Map(types.filter((t) => used.has(t.id)).map((t) => [t.id, t.colour]));
  }
  return colourScale(documentsOf(project).map((d) => colourValue(d, by)));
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
  const types = useTypesStore((s) => s.list);
  const colours = cardColours(project, colourBy, types);
  // A Type is keyed by what it is called, not by the id it is written as.
  const nameOf = (value: string) =>
    colourBy === "type" ? (types.find((t) => t.id === value)?.name ?? value) : value;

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
          {[...colours.keys()]
            .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
            .map((v) => (
              <li key={v}>
                <span className={styles.keyDot} style={{ background: colours.get(v) }} />
                {nameOf(v)}
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}
