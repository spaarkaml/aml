import { useState } from "react";
import { Icon } from "@/app/icons";
import {
  EDGE_LABELS,
  type EdgeKind,
  IDEA_TONES,
  TONE_HEX,
  TONES,
  type Tone,
} from "@/features/diagram/model";
import { only } from "@/features/diagram/selection";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { findNode, useFolioStore } from "@/features/folio/store";
import { nameFor } from "@/features/project/appearances";
import { useProjectStore } from "@/features/project/store";
import { useTypesStore } from "@/features/types/store";
import { focusStage } from "./focus";
import { BIBLE_TYPES, type Destination } from "./notes";
import { useWhiteboardStore } from "./store";
import styles from "./Whiteboard.module.css";

const EDGE_KINDS = Object.keys(EDGE_LABELS) as EdgeKind[];

/** How a tone is shown on its swatch: a mark for an idea, the drawing's own colour otherwise. */
function swatchOf(tone: Tone, idea: boolean): string {
  if (tone === "neutral") return idea ? "var(--aml-surface)" : "var(--aml-text-3)";
  if (idea) return `var(--aml-mark-${tone})`;
  return tone === "yellow" || tone === "orange" ? "var(--aml-text-3)" : TONE_HEX[tone];
}

function Swatches({
  tones,
  value,
  idea,
  onPick,
}: {
  tones: Tone[];
  value: Tone;
  idea: boolean;
  onPick: (tone: Tone) => void;
}) {
  return (
    <div className={styles.swatches} data-testid="whiteboard-tones">
      {tones.map((tone) => (
        <button
          key={tone}
          type="button"
          title={tone}
          aria-label={tone}
          aria-pressed={value === tone}
          className={value === tone ? styles.swatchOn : styles.swatch}
          style={{ background: swatchOf(tone, idea) }}
          onClick={() => onPick(tone)}
        />
      ))}
    </div>
  );
}

/**
 * What can be done to the thing that is selected, in a small bar under the stage: an idea's
 * tone and *Make a Note*, a link's kind and label, a frame's name. It is part of the stage
 * rather than of the screen round it, so it comes along wherever the stage is mounted.
 */
export function SelectionBar() {
  const doc = useWhiteboardStore((s) => s.doc);
  const selection = useWhiteboardStore((s) => s.selection);
  const editing = useWhiteboardStore((s) => s.editing);
  const facts = useWhiteboardStore((s) => s.facts);
  const boardProject = useWhiteboardStore((s) => s.project);
  const project = useProjectStore((s) => s.project);
  const tree = useFolioStore((s) => s.tree);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  if (selection.length === 0 || editing) return null;
  const s = () => useWhiteboardStore.getState();
  const nodeId = only(selection, "node");
  const edgeId = only(selection, "edge");
  const groupId = only(selection, "group");
  const node = nodeId ? doc.nodes.find((n) => n.id === nodeId) : undefined;
  const edge = edgeId ? doc.edges.find((e) => e.id === edgeId) : undefined;
  const group = groupId ? doc.groups.find((g) => g.id === groupId) : undefined;
  const isNote = node?.ref !== undefined;
  const isIdea = node?.kind === "idea" && !isNote;
  const gone = isNote && facts !== null && !facts.has(node?.ref ?? "");

  // Where a Note made from an idea can go: the top of the Project, any of its parts, or —
  // when there is a story bible — one of its Types, through that Type's Template.
  const destinations = (): MenuItem[] => {
    if (!node || !project || project.path !== boardProject) return [];
    const make = (destination: Destination) => () => void s().makeNote(node.id, destination);
    const items: MenuItem[] = [
      { label: "A document in the Project", run: make({ kind: "part", rel: "" }) },
      ...project.binder
        .filter((item) => item.kind === "folder")
        .map((item) => ({
          label: `A document in ${item.rel}`,
          run: make({ kind: "part", rel: item.rel }),
        })),
    ];
    if (project.bible) {
      // The Types a story bible starts with, and any other its folder has been given since —
      // the same ones the Appearances screen offers.
      const folders = (findNode(tree, project.bible)?.children ?? [])
        .filter((child) => child.kind === "folder")
        .map((child) => child.name);
      const seen = new Set<string>();
      for (const type of [...BIBLE_TYPES, ...folders]) {
        if (seen.has(type.toLowerCase())) continue;
        seen.add(type.toLowerCase());
        const known = useTypesStore.getState().find(type);
        items.push({
          label: `Story bible: ${known?.name ?? nameFor(type)}`,
          run: make({ kind: "bible", type }),
        });
      }
    }
    return items;
  };

  return (
    <>
      <div className={styles.bar} data-testid="whiteboard-bar">
        {isIdea && node ? (
          <>
            <Swatches
              tones={IDEA_TONES}
              value={node.tone}
              idea
              onPick={(tone) => s().patchNode(node.id, { tone })}
            />
            <button
              type="button"
              className={styles.barButton}
              disabled={!node.text.trim() || project?.path !== boardProject}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                setMenu({ x: box.left, y: box.top - 8 });
              }}
              data-testid="whiteboard-make-note"
            >
              Make a Note…
            </button>
          </>
        ) : null}

        {isNote && node ? (
          gone ? (
            <span className={styles.barText} data-testid="whiteboard-missing">
              This Note is missing. Its card keeps what it last said.
            </span>
          ) : (
            <button
              type="button"
              className={styles.barButton}
              onClick={() => s().openNode(node.id)}
              data-testid="whiteboard-open-note"
            >
              Open the Note
            </button>
          )
        ) : null}

        {node && !isIdea && !isNote ? (
          <Swatches
            tones={TONES}
            value={node.tone}
            idea={false}
            onPick={(tone) => s().patchNode(node.id, { tone })}
          />
        ) : null}

        {edge ? (
          <>
            <select
              className={styles.barField}
              aria-label="Kind of link"
              value={edge.kind}
              onChange={(e) => s().patchEdge(edge.id, { kind: e.target.value as EdgeKind })}
              data-testid="whiteboard-link-kind"
            >
              {EDGE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {EDGE_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              className={styles.barField}
              aria-label="Label on the link"
              placeholder="Label"
              data-diagram-text
              value={edge.label}
              onChange={(e) =>
                s().patchEdge(edge.id, { label: e.target.value }, `text:edge:${edge.id}`)
              }
              onBlur={() => s().commit()}
              data-testid="whiteboard-link-label"
            />
          </>
        ) : null}

        {group ? (
          <>
            <input
              className={styles.barField}
              aria-label={group.shape === "rect" ? "Name of the frame" : "Name of the grouping"}
              placeholder="Name"
              data-diagram-text
              value={group.text}
              onChange={(e) =>
                s().patchGroup(group.id, { text: e.target.value }, `text:group:${group.id}`)
              }
              onBlur={() => s().commit()}
              data-testid="whiteboard-frame-name"
            />
            <Swatches
              tones={TONES}
              value={group.tone}
              idea={false}
              onPick={(tone) => s().patchGroup(group.id, { tone })}
            />
          </>
        ) : null}

        {selection.length > 1 ? (
          <span className={styles.barText}>{selection.length} selected</span>
        ) : null}

        <button
          type="button"
          className={styles.barIcon}
          onClick={() => s().removeSelected()}
          // A Note's card is only its card: taking it off the Whiteboard leaves the Note alone.
          title={isNote ? "Take this card off the Whiteboard" : "Delete"}
          aria-label={isNote ? "Take this card off the Whiteboard" : "Delete"}
          data-testid="whiteboard-delete"
        >
          <Icon name="trash" size={14} />
        </button>
      </div>
      {/* Beside the bar, not in it: the menu places itself against the window. */}
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={destinations()}
          onClose={() => {
            setMenu(null);
            focusStage();
          }}
        />
      ) : null}
    </>
  );
}
