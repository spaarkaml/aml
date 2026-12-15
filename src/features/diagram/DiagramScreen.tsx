import { useEffect, useRef } from "react";
import { Icon } from "@/app/icons";
import { formatShortcut } from "@/features/commands/registry";
import { getActiveEditor } from "@/features/editor/editorRef";
import { modLabel } from "@/lib/platform";
import styles from "./DiagramScreen.module.css";
import { DiagramStage, focusInspectorText, isField } from "./DiagramStage";
import {
  EDGE_LABELS,
  type EdgeKind,
  FAMILIES,
  framed,
  GRID,
  type GroupShape,
  KINDS,
  type NodeKind,
  TONE_HEX,
  TONES,
  type Tone,
} from "./model";
import { only, type Selection } from "./selection";
import { outlineOf } from "./shapes";
import { useDiagramStore } from "./store";

const EDGE_KINDS = Object.keys(EDGE_LABELS) as EdgeKind[];
/** What Tab moves between: the editor's own controls, and nothing behind it. */
const TABBABLE = 'button:not([disabled]):not([tabindex="-1"]), input, select, textarea';
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The palette button's picture is the shape itself, drawn by the code that draws the real one. */
function KindGlyph({ kind }: { kind: NodeKind }) {
  const node = { id: "g", kind, x: 2, y: 2, w: 22, h: 14, tone: "neutral" as Tone, text: "" };
  return (
    <svg className={styles.glyph} viewBox="0 0 26 18" aria-hidden="true">
      <path
        d={outlineOf(node)}
        fill="currentColor"
        fillOpacity={0.18}
        stroke="currentColor"
        strokeWidth={1.2}
      />
    </svg>
  );
}

function ToneSwatches({ value, onPick }: { value: Tone; onPick: (tone: Tone) => void }) {
  return (
    <div className={styles.swatches}>
      {TONES.map((tone) => (
        <button
          key={tone}
          type="button"
          title={tone}
          aria-label={tone}
          aria-pressed={value === tone}
          className={value === tone ? styles.swatchOn : styles.swatch}
          style={{ background: tone === "neutral" ? "var(--aml-text-3)" : TONE_HEX[tone] }}
          onClick={() => onPick(tone)}
        />
      ))}
    </div>
  );
}

/**
 * The diagram editor (WP-7.1).
 *
 * What it produces is an ordinary `.svg` in the note's assets folder, referenced by an
 * ordinary image link — so a diagram is readable everywhere your notes are, and re-editable
 * here because the file carries its own model. See `docs/specs/WP-7.1-diagrams.md`.
 */
export function DiagramScreen() {
  const open = useDiagramStore((s) => s.open);
  const doc = useDiagramStore((s) => s.doc);
  const tool = useDiagramStore((s) => s.tool);
  const selection = useDiagramStore((s) => s.selection);
  const target = useDiagramStore((s) => s.target);
  const saving = useDiagramStore((s) => s.saving);
  const error = useDiagramStore((s) => s.error);
  const dirty = useDiagramStore((s) => s.dirty);
  const confirming = useDiagramStore((s) => s.confirming);
  useDiagramStore((s) => s.editing);
  const setTool = useDiagramStore((s) => s.setTool);
  const requestClose = useDiagramStore((s) => s.requestClose);
  const panel = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  /** Set while a finished drawing is being handed to the note: the one time focus should leave. */
  const leaving = useRef(false);

  // The editor takes the keyboard when it opens and gives it back when it closes. Without
  // this, whatever was typed while it was up went into the note underneath.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    leaving.current = false;
    panel.current?.focus();
    const pull = (e: FocusEvent) => {
      const el = panel.current;
      if (leaving.current) return;
      if (el && e.target instanceof Node && !el.contains(e.target)) el.focus();
    };
    // The last line of defence, for focus that got out some way nobody thought of: a key
    // pressed outside the editor while it is open is not delivered, and focus comes back.
    const guard = (e: KeyboardEvent) => {
      const el = panel.current;
      if (leaving.current || !el || !(e.target instanceof Node) || el.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      el.focus();
    };
    document.addEventListener("focusin", pull);
    window.addEventListener("keydown", guard, true);
    return () => {
      document.removeEventListener("focusin", pull);
      window.removeEventListener("keydown", guard, true);
      // Inserting has already put the caret in the note, beside the new drawing.
      if (leaving.current) return;
      if (before instanceof HTMLElement && before.isConnected && before !== document.body) {
        before.focus();
      }
    };
  }, [open]);

  // Focus falls out of the editor without any event when the thing that held it goes away —
  // a label that has just been finished, a button that was only there for the selection.
  // Looked for after every render, since a render is what takes them away; `editing` is read
  // here for no other reason than to have one when a label closes.
  useEffect(() => {
    const el = panel.current;
    if (open && el && !el.contains(document.activeElement)) el.focus();
  });

  // The question is asked with the safe answer under the hand: Enter keeps the work.
  useEffect(() => {
    if (confirming) keep.current?.focus();
  }, [confirming]);

  if (!open) return null;

  const soleNode = only(selection, "node");
  const soleEdge = only(selection, "edge");
  const soleGroup = only(selection, "group");
  const node = soleNode ? doc.nodes.find((n) => n.id === soleNode) : undefined;
  const edge = soleEdge ? doc.edges.find((e) => e.id === soleEdge) : undefined;
  const group = soleGroup ? doc.groups.find((g) => g.id === soleGroup) : undefined;

  const onSave = async () => {
    const s = useDiagramStore.getState();
    const result = await s.save();
    if (!result) return;
    // A diagram that is already in the note only needs writing; a new one needs putting there.
    if (result.fresh) {
      leaving.current = true;
      const editor = getActiveEditor();
      editor
        ?.chain()
        .focus()
        .setImage({ src: result.markdownPath, alt: doc.nodes[0]?.text ?? "Diagram" })
        .run();
    }
    s.close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The editor keeps its keys to itself: nothing pressed here is a shortcut for the note
    // or the app behind it.
    e.stopPropagation();
    const s = useDiagramStore.getState();
    const typing = isField(e.target);
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (e.key === "Tab") {
      const el = panel.current;
      const stops = el ? [...el.querySelectorAll<HTMLElement>(TABBABLE)] : [];
      const first = stops[0];
      const last = stops[stops.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === el)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first?.focus();
      }
      return;
    }
    if (e.key === "Escape") {
      // Escape backs out of one thing at a time, innermost first, and never out of the
      // editor from inside a field: leaving a label is not leaving the drawing.
      if (typing) {
        (e.target as HTMLElement).blur();
        panel.current?.focus();
      } else if (s.confirming) s.keepEditing();
      else if (s.linking) s.setLinking(null);
      else if (s.tool !== "select") s.setTool("select");
      else s.requestClose();
      return;
    }
    // While the question is up, the only thing to do is answer it.
    if (s.confirming) return;
    if (mod && key === "z") {
      e.preventDefault();
      if (e.shiftKey) s.redo();
      else s.undo();
      return;
    }
    if (typing) {
      // Enter finishes a one-line field, as it finishes a label on the stage. The shape's
      // text box in the inspector is left alone: there Enter is how a second line is begun.
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
        e.target.blur();
        panel.current?.focus();
      }
      return;
    }
    if (mod && key === "d") {
      e.preventDefault();
      s.duplicateSelected();
      return;
    }
    if (mod && key === "a") {
      // Everything that can be moved; the links come along with their ends.
      e.preventDefault();
      const all: Selection = [
        ...s.doc.groups.map((g) => ({ kind: "group" as const, id: g.id })),
        ...s.doc.nodes.map((n) => ({ kind: "node" as const, id: n.id })),
      ];
      s.select(all);
      return;
    }
    if (mod || e.altKey) return;
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      s.removeSelected();
      return;
    }
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      const step = e.shiftKey ? GRID * 5 : GRID;
      s.nudge(arrow[0] * step, arrow[1] * step);
      return;
    }
    // Enter on a button is that button's; anywhere else it opens the selected thing's text.
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      const id = only(s.selection, "node");
      if (id) {
        e.preventDefault();
        s.setEditing(id);
      } else if (s.selection.length === 1) {
        e.preventDefault();
        focusInspectorText();
      }
    }
  };

  /** A tool is picked up with the pointer and used with the keyboard free, so focus goes back. */
  const pickUp = (next: NodeKind | "select") => {
    setTool(next);
    panel.current?.focus();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys of everything inside are handled in one place, as the pointer is on the stage
    <div className={styles.backdrop} data-testid="diagram-backdrop" onKeyDown={onKeyDown}>
      <button
        type="button"
        className={styles.backdropButton}
        // Prevented, or the press would hand focus to this button — which is outside the editor.
        onMouseDown={(e) => {
          e.preventDefault();
          requestClose();
        }}
        tabIndex={-1}
        aria-label="Close the diagram editor"
      />
      <div
        ref={panel}
        className={styles.panel}
        role="dialog"
        aria-label="Diagram editor"
        tabIndex={-1}
        data-diagram-panel
        onBlur={(e) => {
          // Focus gone to nothing at all: a browser that does not focus the button it was
          // pressed on leaves it on the page, where keys would reach the note again.
          if (e.relatedTarget) return;
          requestAnimationFrame(() => {
            const el = panel.current;
            if (el && !el.contains(document.activeElement)) el.focus();
          });
        }}
      >
        <div className={styles.head}>
          <h2>{target?.assetPath ? "Edit diagram" : "New diagram"}</h2>
          <div className={styles.spacer} />
          {error ? <span className={styles.error}>{error}</span> : null}
          <button
            type="button"
            className={styles.ghost}
            onClick={() => useDiagramStore.getState().fitToDrawing()}
          >
            Fit to drawing
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={saving || !target}
            onClick={() => void onSave()}
            data-testid="diagram-save"
          >
            {target?.assetPath ? "Save" : "Insert"}
          </button>
          <button
            type="button"
            className={styles.close}
            onClick={requestClose}
            aria-label="Close"
            data-testid="diagram-close"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.rail}>
            <div className={styles.railGroup}>
              <button
                type="button"
                className={tool === "select" ? styles.toolActive : styles.tool}
                aria-pressed={tool === "select"}
                onClick={() => pickUp("select")}
                data-testid="diagram-tool-select"
              >
                Select
              </button>
            </div>
            {FAMILIES.map((family) => (
              <div key={family} className={styles.railGroup}>
                <p className={styles.railTitle}>{family}</p>
                {(Object.keys(KINDS) as NodeKind[])
                  .filter((k) => KINDS[k].family === family)
                  .map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={tool === kind ? styles.toolActive : styles.tool}
                      aria-pressed={tool === kind}
                      onClick={() => pickUp(tool === kind ? "select" : kind)}
                      data-testid={`diagram-tool-${kind}`}
                    >
                      <KindGlyph kind={kind} />
                      {KINDS[kind].label}
                    </button>
                  ))}
              </div>
            ))}
            <div className={styles.railGroup}>
              <p className={styles.railTitle}>Grouping</p>
              {(["circle", "rect"] as GroupShape[]).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  className={styles.tool}
                  onClick={() => {
                    const s = useDiagramStore.getState();
                    const page = framed(s.doc);
                    s.placeGroup(shape, page.x + page.width / 2, page.y + page.height / 2);
                    // Back to the editor, so Enter names the new group instead of adding another.
                    panel.current?.focus();
                  }}
                  data-testid={`diagram-group-${shape}`}
                >
                  <svg className={styles.glyph} viewBox="0 0 26 18" aria-hidden="true">
                    {shape === "circle" ? (
                      <ellipse
                        cx={13}
                        cy={9}
                        rx={11}
                        ry={7}
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray="3 2"
                      />
                    ) : (
                      <rect
                        x={2}
                        y={2}
                        width={22}
                        height={14}
                        rx={4}
                        fill="none"
                        stroke="currentColor"
                        strokeDasharray="3 2"
                      />
                    )}
                  </svg>
                  {shape === "circle" ? "Circle" : "Box"}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.stage}>
            <DiagramStage />
          </div>

          <div className={styles.inspector}>
            {node ? (
              <>
                <div className={styles.field}>
                  <label htmlFor="diagram-text">Text</label>
                  <textarea
                    id="diagram-text"
                    data-diagram-text
                    value={node.text}
                    onChange={(e) =>
                      useDiagramStore
                        .getState()
                        .patchNode(node.id, { text: e.target.value }, `text:node:${node.id}`)
                    }
                    onBlur={() => useDiagramStore.getState().commit()}
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="diagram-kind">Kind</label>
                  <select
                    id="diagram-kind"
                    value={node.kind}
                    onChange={(e) =>
                      useDiagramStore
                        .getState()
                        .patchNode(node.id, { kind: e.target.value as NodeKind })
                    }
                  >
                    {(Object.keys(KINDS) as NodeKind[]).map((k) => (
                      <option key={k} value={k}>
                        {KINDS[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.field}>
                  <span>Colour</span>
                  <ToneSwatches
                    value={node.tone}
                    onPick={(tone) => useDiagramStore.getState().patchNode(node.id, { tone })}
                  />
                </div>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => useDiagramStore.getState().removeSelected()}
                >
                  Delete
                </button>
              </>
            ) : null}

            {edge ? (
              <>
                <div className={styles.field}>
                  <label htmlFor="diagram-edge-kind">Link</label>
                  <select
                    id="diagram-edge-kind"
                    value={edge.kind}
                    onChange={(e) =>
                      useDiagramStore
                        .getState()
                        .patchEdge(edge.id, { kind: e.target.value as EdgeKind })
                    }
                  >
                    {EDGE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {EDGE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.field}>
                  <label htmlFor="diagram-edge-label">Label</label>
                  <input
                    id="diagram-edge-label"
                    data-diagram-text
                    value={edge.label}
                    placeholder="+ or −"
                    onChange={(e) =>
                      useDiagramStore
                        .getState()
                        .patchEdge(edge.id, { label: e.target.value }, `text:edge:${edge.id}`)
                    }
                    onBlur={() => useDiagramStore.getState().commit()}
                  />
                </div>
                <div className={styles.field}>
                  <span>Colour</span>
                  <ToneSwatches
                    value={edge.tone}
                    onPick={(tone) => useDiagramStore.getState().patchEdge(edge.id, { tone })}
                  />
                </div>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => useDiagramStore.getState().removeSelected()}
                >
                  Delete
                </button>
              </>
            ) : null}

            {group ? (
              <>
                <div className={styles.field}>
                  <label htmlFor="diagram-group-text">Name</label>
                  <input
                    id="diagram-group-text"
                    data-diagram-text
                    value={group.text}
                    onChange={(e) =>
                      useDiagramStore
                        .getState()
                        .patchGroup(group.id, { text: e.target.value }, `text:group:${group.id}`)
                    }
                    onBlur={() => useDiagramStore.getState().commit()}
                  />
                </div>
                <div className={styles.field}>
                  <span>Colour</span>
                  <ToneSwatches
                    value={group.tone}
                    onPick={(tone) => useDiagramStore.getState().patchGroup(group.id, { tone })}
                  />
                </div>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => useDiagramStore.getState().removeSelected()}
                >
                  Delete
                </button>
              </>
            ) : null}

            {selection.length > 1 ? (
              <>
                <p className={styles.empty} data-testid="diagram-selected-count">
                  {selection.length} things selected. Drag one to move them all; the arrow keys
                  nudge them, and {formatShortcut("mod+d")} sets a copy down beside them.
                </p>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => useDiagramStore.getState().duplicateSelected()}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => useDiagramStore.getState().removeSelected()}
                >
                  Delete
                </button>
              </>
            ) : null}

            {selection.length === 0 ? (
              <p className={styles.empty}>
                Double-click the page for a card and type to name it. Or pick a shape on the left
                and click wherever one should go: it stays picked up until Escape. Drag from one of
                a selected shape's four dots onto another shape to join them.
              </p>
            ) : null}
          </div>
        </div>

        {confirming ? (
          <div className={styles.foot} data-testid="diagram-discard-prompt">
            <span className={styles.ask}>
              {target?.assetPath
                ? "Discard the changes to this diagram?"
                : "Discard this diagram? It has not been inserted."}
            </span>
            <div className={styles.spacer} />
            <button
              ref={keep}
              type="button"
              className={styles.ghost}
              onClick={() => useDiagramStore.getState().keepEditing()}
              data-testid="diagram-keep"
            >
              Keep editing
            </button>
            <button
              type="button"
              className={styles.danger}
              onClick={() => useDiagramStore.getState().close()}
              data-testid="diagram-discard"
            >
              Discard
            </button>
          </div>
        ) : (
          <div className={styles.foot}>
            <span>
              {doc.nodes.length} {doc.nodes.length === 1 ? "shape" : "shapes"}, {doc.edges.length}{" "}
              {doc.edges.length === 1 ? "link" : "links"}
            </span>
            <span>{dirty ? "Unsaved" : "Saved"}</span>
            <div className={styles.spacer} />
            <span>
              Two fingers or Space-drag move the page · pinch or {modLabel}-scroll zooms ·{" "}
              {formatShortcut("mod+z")} undoes
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
