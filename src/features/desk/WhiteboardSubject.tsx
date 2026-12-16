import { useState } from "react";
import { EDGE_LABELS, type EdgeKind, IDEA_TONES, TONES } from "@/features/diagram/model";
import { useFolioStore } from "@/features/folio/store";
import { destinationsFor } from "@/features/whiteboard/destinations";
import { Swatches } from "@/features/whiteboard/SelectionBar";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import type { Project } from "@/ipc";
import { nodeRef } from "./boardSelection";
import styles from "./bodies.module.css";
import { noteRef } from "./selection";
import { useDeskStore } from "./store";
import own from "./whiteboardBodies.module.css";

const EDGE_KINDS = Object.keys(EDGE_LABELS) as EdgeKind[];

/** The first line of what a card says, or what to call it when it says nothing. */
const titleOf = (text: string, fallback = "A card") => text.split("\n")[0]?.trim() || fallback;

interface Props {
  project: Project;
  subject: { kind: "idea" | "link" | "frame"; whiteboard: string; id: string };
}

/**
 * The Context panel for what is on a Whiteboard and is not a Note's card (WP-5.12 A): an
 * idea, a link or a frame. Everything here is the Whiteboard store's own acts, so it saves
 * itself and undoes by the gesture exactly as when it is done on the canvas.
 */
export function WhiteboardSubject({ project, subject }: Props) {
  const open = useWhiteboardStore((s) => s.path === subject.whiteboard);
  if (!open) {
    return (
      <div className={styles.body} data-testid="board-body" data-subject={subject.kind}>
        <p className={styles.meta}>
          That Whiteboard is not showing, so there is nothing of it to describe here.
        </p>
      </div>
    );
  }
  return subject.kind === "idea" ? (
    <IdeaBody project={project} id={subject.id} />
  ) : subject.kind === "link" ? (
    <LinkBody id={subject.id} />
  ) : (
    <FrameBody id={subject.id} />
  );
}

/** What the open Whiteboard calls a card, and what selecting it names. */
function useBoard() {
  const doc = useWhiteboardStore((s) => s.doc);
  const name = useWhiteboardStore((s) => s.name);
  const path = useWhiteboardStore((s) => s.path) ?? "";
  const project = useWhiteboardStore((s) => s.project) ?? "";
  return { doc, name, path, project };
}

const board = () => useWhiteboardStore.getState();

/** The destination last chosen, so a run of ideas turned into Notes asks once. */
let lastDestination = 0;

function IdeaBody({ project, id }: { project: Project; id: string }) {
  const { doc, name, path, project: boardProject } = useBoard();
  const tree = useFolioStore((s) => s.tree);
  const [destination, setDestination] = useState(lastDestination);
  const [making, setMaking] = useState(false);
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) return null;

  const places = destinationsFor(project, tree);
  const here = project.path === boardProject;
  const isIdea = node.kind === "idea" && node.ref === undefined;
  const linked = doc.edges.flatMap((e) => {
    const other = e.from === id ? e.to : e.to === id ? e.from : null;
    const card = other ? doc.nodes.find((n) => n.id === other) : undefined;
    return card ? [{ edge: e.id, out: e.from === id, card }] : [];
  });

  const make = async () => {
    const place = places[Math.min(destination, places.length - 1)];
    if (!place || making) return;
    setMaking(true);
    const made = await board().makeNote(id, place.destination);
    setMaking(false);
    // It is that Note's card now: the selection follows it, whichever lens is showing.
    if (made) useDeskStore.getState().select(noteRef(made));
  };

  return (
    <div className={styles.body} data-testid="board-body" data-subject="idea">
      <header className={styles.head}>
        <h2 className={styles.title} data-testid="idea-title">
          {isIdea ? "An idea" : titleOf(node.text)}
        </h2>
        <p className={styles.sub}>On the Whiteboard “{name}” · not yet a Note</p>
      </header>

      <section className={styles.group}>
        <label className={styles.label} htmlFor="idea-text">
          What it says
        </label>
        <textarea
          id="idea-text"
          className={own.area}
          value={node.text}
          data-diagram-text
          onChange={(e) => board().patchNode(id, { text: e.target.value }, `text:node:${id}`)}
          onBlur={() => board().commit()}
          data-testid="idea-text"
        />
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Tone</h3>
        <Swatches
          tones={isIdea ? IDEA_TONES : TONES}
          value={node.tone}
          idea={isIdea}
          onPick={(tone) => board().patchNode(id, { tone })}
        />
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Linked to</h3>
        {linked.length === 0 ? (
          <p className={styles.meta}>Nothing yet. Tab in the capture field links the next one.</p>
        ) : (
          <ul className={styles.rows} data-testid="idea-links">
            {linked.map((l) => (
              <li key={l.edge}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() =>
                    useDeskStore.getState().select(nodeRef(l.card, boardProject, path))
                  }
                >
                  <span className={styles.rowName}>{titleOf(l.card.text)}</span>
                  <span className={styles.rowValue}>{l.out ? "to" : "from"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isIdea && here ? (
        <section className={styles.group}>
          <h3 className={styles.heading}>Make a Note</h3>
          <select
            className={own.select}
            aria-label="Where the Note goes"
            value={Math.min(destination, places.length - 1)}
            onChange={(e) => {
              lastDestination = Number(e.target.value);
              setDestination(lastDestination);
            }}
            data-testid="idea-destination"
          >
            {places.map((p, i) => (
              <option key={p.label} value={i}>
                {p.label}
              </option>
            ))}
          </select>
          <p className={own.note}>The first line is its title; the rest is its synopsis.</p>
        </section>
      ) : null}

      <div className={styles.foot}>
        {isIdea && here ? (
          <button
            type="button"
            className={`${styles.action} ${styles.primary}`}
            disabled={!node.text.trim() || making}
            onClick={() => void make()}
            data-testid="idea-make-note"
          >
            Make a Note
          </button>
        ) : null}
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            board().select([{ kind: "node", id }]);
            board().removeSelected();
          }}
          data-testid="idea-remove"
        >
          Delete
        </button>
      </div>
    </div>
  );
}

function LinkBody({ id }: { id: string }) {
  const { doc, name, path, project } = useBoard();
  const edge = doc.edges.find((e) => e.id === id);
  if (!edge) return null;
  const from = doc.nodes.find((n) => n.id === edge.from);
  const to = doc.nodes.find((n) => n.id === edge.to);
  const select = (card: typeof from) =>
    card && useDeskStore.getState().select(nodeRef(card, project, path));

  return (
    <div className={styles.body} data-testid="board-body" data-subject="link">
      <header className={styles.head}>
        <h2 className={styles.title}>{EDGE_LABELS[edge.kind]}</h2>
        <p className={styles.sub}>
          {titleOf(from?.text ?? "")} → {titleOf(to?.text ?? "")} · on “{name}”
        </p>
      </header>

      <section className={styles.group}>
        <label className={styles.label} htmlFor="link-label">
          Label
        </label>
        <input
          id="link-label"
          className={styles.input}
          value={edge.label}
          placeholder="Label"
          data-diagram-text
          onChange={(e) => board().patchEdge(id, { label: e.target.value }, `text:edge:${id}`)}
          onBlur={() => board().commit()}
          data-testid="link-label"
        />
        <label className={styles.label} htmlFor="link-kind">
          Kind
        </label>
        <select
          id="link-kind"
          className={own.select}
          value={edge.kind}
          onChange={(e) => board().patchEdge(id, { kind: e.target.value as EdgeKind })}
          data-testid="link-kind"
        >
          {EDGE_KINDS.map((k) => (
            <option key={k} value={k}>
              {EDGE_LABELS[k]}
            </option>
          ))}
        </select>
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Between</h3>
        <ul className={styles.rows}>
          {[
            { key: "from", card: from },
            { key: "to", card: to },
          ].map(({ key, card }) => (
            <li key={key}>
              <button type="button" className={styles.row} onClick={() => select(card)}>
                <span className={styles.rowName}>{titleOf(card?.text ?? "")}</span>
                <span className={styles.rowValue}>{key}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.foot}>
        <button
          type="button"
          className={styles.action}
          onClick={() => board().patchEdge(id, { from: edge.to, to: edge.from })}
          data-testid="link-reverse"
        >
          Reverse
        </button>
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            board().select([{ kind: "edge", id }]);
            board().removeSelected();
          }}
          data-testid="link-remove"
        >
          Remove
        </button>
      </div>
    </div>
  );
}

function FrameBody({ id }: { id: string }) {
  const { doc, name } = useBoard();
  const frame = doc.groups.find((g) => g.id === id);
  if (!frame) return null;
  return (
    <div className={styles.body} data-testid="board-body" data-subject="frame">
      <header className={styles.head}>
        <h2 className={styles.title}>{frame.text.trim() || "A frame"}</h2>
        <p className={styles.sub}>
          {frame.shape === "rect" ? "A frame" : "A grouping"} on “{name}”
        </p>
      </header>
      <section className={styles.group}>
        <label className={styles.label} htmlFor="frame-name">
          Name
        </label>
        <input
          id="frame-name"
          className={styles.input}
          value={frame.text}
          placeholder="Name"
          data-diagram-text
          onChange={(e) => board().patchGroup(id, { text: e.target.value }, `text:group:${id}`)}
          onBlur={() => board().commit()}
          data-testid="frame-name"
        />
      </section>
      <section className={styles.group}>
        <h3 className={styles.heading}>Tone</h3>
        <Swatches
          tones={TONES}
          value={frame.tone}
          idea={false}
          onPick={(tone) => board().patchGroup(id, { tone })}
        />
      </section>
    </div>
  );
}
