import { confirm } from "@tauri-apps/plugin-dialog";
import { type CSSProperties, type DragEvent, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { selectable, useSelected } from "@/features/desk/pick";
import { noteRef, threadRef } from "@/features/desk/selection";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useTabsStore } from "@/features/tabs/store";
import type { BinderItem } from "@/ipc";
import { CardMenu, CardMenuButton, type Point, RenameField } from "./CardMenu";
import { colourScale, documentsOf } from "./project";
import { useProjectStore } from "./store";
import styles from "./ThreadsScreen.module.css";
import {
  type Column,
  cellOf,
  columnsOf,
  describeStats,
  documentsOn,
  firstLine,
  type Lane,
  lanesOf,
  moveBetween,
  shiftThread,
  threadStats,
  tidyThreads,
} from "./threads";

const DRAG_TYPE = "application/x-aml-thread";

/** What a dragged card carries: the document, and the lane it was picked up from. */
interface Dragged {
  note: string;
  from: string | null;
}

/** One card of the several a document may have here: the document, and the lane it is in. */
interface Placed {
  note: string;
  lane: string | null;
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * The Threads screen (WP-5.10): the book as its plot threads. Each thread is a lane running
 * left to right through the top level of the Binder, with a card wherever a document
 * advances it — and a faint rule wherever none does, which is the thing the Corkboard
 * cannot show: the subplot that goes quiet for six chapters.
 *
 * A thread is only a name in a document's own `threads:` front matter (ADR-004), so this
 * screen holds nothing of its own either. The manifest keeps the one thing the files cannot
 * say, the order of the lanes. Documents are not reordered from here: the Binder and the
 * Corkboard do that, and a second place to do it would be a second order to keep.
 *
 * A lens of the Desk (WP-5.12): a lane's head selects the Thread, a card selects its
 * document — in every lane it has a card in — and a double-click opens it on the Page.
 */
export function ThreadsScreen() {
  const project = useProjectStore((s) => s.project);
  const setThreads = useProjectStore((s) => s.setThreads);
  const noteThreads = useProjectStore((s) => s.noteThreads);
  const renameThread = useProjectStore((s) => s.renameThread);
  const [laneMenu, setLaneMenu] = useState<(Point & { items: MenuItem[] }) | null>(null);
  const [cardMenu, setCardMenu] = useState<(Point & Placed) | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // A document on two threads has two cards; the name is typed on the one that was asked.
  const [renamingCard, setRenamingCard] = useState<Placed | null>(null);
  const [adding, setAdding] = useState(false);

  if (!project) return null;
  if (documentsOf(project).length === 0) {
    return (
      <div className={styles.threads} data-testid="threads">
        <p className={styles.empty}>Nothing in this Project yet.</p>
      </div>
    );
  }

  const threads = project.threads;
  const columns = columnsOf(project);
  const lanes = lanesOf(project);
  // Over every lane at once, so no two threads share a colour while the palette lasts, and
  // from the names alone, so nothing about a lane's colour needs storing.
  const colours = colourScale(threads);

  const add = (name: string) => {
    setAdding(false);
    const next = tidyThreads([...threads, name]);
    if (!sameList(next, threads)) void setThreads(next);
  };

  const remove = async (thread: string) => {
    // Removing a thread nothing is on only forgets where its lane stood. One that documents
    // are on rewrites each of them, so that is asked first.
    const on = documentsOn(project, thread);
    if (on > 0) {
      const ok = await confirm(
        `Take "${thread}" off the ${on === 1 ? "document" : `${on} documents`} on it?`,
        { title: "Remove thread", kind: "warning", okLabel: "Remove", cancelLabel: "Cancel" },
      );
      if (!ok) return;
      await renameThread(thread, "");
      return;
    }
    await setThreads(threads.filter((t) => t !== thread));
  };

  const laneItems = (thread: string): MenuItem[] => {
    const up = shiftThread(threads, thread, -1);
    const down = shiftThread(threads, thread, 1);
    return [
      { label: "Rename", run: () => setRenaming(thread) },
      ...(up ? [{ label: "Move up", run: () => void setThreads(up) }] : []),
      ...(down ? [{ label: "Move down", run: () => void setThreads(down) }] : []),
      { label: "Remove", danger: true, run: () => void remove(thread) },
    ];
  };

  const drop = (dragged: Dragged, to: string | null) => {
    const item = project.binder.find((i) => i.path === dragged.note);
    if (!item) return;
    const next = moveBetween(item.threads, dragged.from, to);
    if (!sameList(next, item.threads)) void noteThreads(item.path, next);
  };

  const menuItem = cardMenu ? project.binder.find((i) => i.path === cardMenu.note) : undefined;

  return (
    <div className={styles.threads} data-testid="threads">
      {threads.length === 0 ? (
        <p className={styles.hint} data-testid="threads-hint">
          A thread is one strand of the story — the main plot, the romance, the mystery. Add one,
          then drag onto it the documents that carry it forward.
        </p>
      ) : null}

      <div className={styles.scroll}>
        <table
          className={styles.table}
          style={{ "--columns": columns.length } as CSSProperties}
          data-testid="threads-table"
        >
          <colgroup>
            <col className={styles.laneCol} />
            {columns.map((c) => (
              <col key={c.key} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={styles.corner}>
                Thread
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={styles.column}
                  title={c.name}
                  data-testid="thread-column"
                >
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lanes.map((lane) => (
              <LaneRow
                key={lane.thread ?? "\u0000none"}
                lane={lane}
                columns={columns}
                colour={lane.thread === null ? null : (colours.get(lane.thread) ?? null)}
                renaming={lane.thread !== null && renaming === lane.thread}
                renamingCard={renamingCard?.lane === lane.thread ? renamingCard.note : null}
                onCardRenamed={() => setRenamingCard(null)}
                onRename={(to) => {
                  setRenaming(null);
                  if (lane.thread !== null && to && to !== lane.thread) {
                    void renameThread(lane.thread, to);
                  }
                }}
                onLaneMenu={(at) => {
                  if (lane.thread !== null) setLaneMenu({ ...at, items: laneItems(lane.thread) });
                }}
                onCardMenu={(at, item) =>
                  setCardMenu({ ...at, note: item.path, lane: lane.thread })
                }
                onDrop={(dragged) => drop(dragged, lane.thread)}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.add}>
        {adding ? (
          <InlineField
            placeholder="Thread name"
            label="Name the new thread"
            testId="thread-name-input"
            onCommit={add}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button
            type="button"
            className={styles.addButton}
            onClick={() => setAdding(true)}
            data-testid="thread-add"
          >
            <Icon name="plus" size={12} />
            Thread
          </button>
        )}
      </div>

      {laneMenu ? (
        <ContextMenu
          x={laneMenu.x}
          y={laneMenu.y}
          items={laneMenu.items}
          onClose={() => setLaneMenu(null)}
        />
      ) : null}
      {cardMenu && menuItem ? (
        <CardMenu
          at={cardMenu}
          item={menuItem}
          onRename={() => setRenamingCard({ note: cardMenu.note, lane: cardMenu.lane })}
          onClose={() => setCardMenu(null)}
        />
      ) : null}
    </div>
  );
}

interface LaneRowProps {
  lane: Lane;
  columns: Column[];
  colour: string | null;
  renaming: boolean;
  /** The document whose card in this lane is having its name typed, if one is. */
  renamingCard: string | null;
  onCardRenamed: () => void;
  onRename: (to: string) => void;
  onLaneMenu: (at: Point) => void;
  onCardMenu: (at: Point, item: BinderItem) => void;
  onDrop: (dragged: Dragged) => void;
}

function LaneRow({
  lane,
  columns,
  colour,
  renaming,
  renamingCard,
  onCardRenamed,
  onRename,
  onLaneMenu,
  onCardMenu,
  onDrop,
}: LaneRowProps) {
  const [over, setOver] = useState(false);
  // The lane of documents on no thread is not a Thread, and there is nothing to select.
  const ref = lane.thread === null ? null : threadRef(lane.thread);
  const selected = useSelected(ref ?? "");
  const stats = threadStats(columns, lane.thread);
  const loose = columns.reduce((n, c) => n + cellOf(c, null).length, 0);

  return (
    <tr
      className={styles.lane}
      style={colour ? ({ "--lane-tint": colour } as CSSProperties) : undefined}
      data-over={over ? "" : undefined}
      data-thread={lane.thread ?? ""}
      data-lane-selected={selected ? "" : undefined}
      data-testid="thread-lane"
      onDragOver={(e: DragEvent<HTMLTableRowElement>) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={(e) => {
        // Crossing from one cell of the lane to the next is not leaving the lane.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dragged = readDragged(e.dataTransfer.getData(DRAG_TYPE));
        if (dragged) onDrop(dragged);
      }}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard selects with the arrow keys (desk/commands) */}
      <th
        scope="row"
        className={styles.laneHead}
        {...(ref && !renaming ? selectable(ref, selected) : {})}
        onContextMenu={(e) => {
          if (lane.thread === null) return;
          e.preventDefault();
          onLaneMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {renaming ? (
          <InlineField
            initial={lane.name}
            placeholder="Thread name"
            label={`Rename ${lane.name}`}
            testId="thread-name-input"
            onCommit={onRename}
            // Abandoned is "leave it as it was", which an empty name already means here.
            onCancel={() => onRename("")}
          />
        ) : (
          <>
            <span className={styles.laneTitle}>
              <span className={styles.laneDot} />
              <span className={styles.laneName} title={lane.name} data-testid="thread-name">
                {lane.name}
              </span>
              {lane.thread !== null ? (
                <button
                  type="button"
                  className={styles.more}
                  aria-haspopup="menu"
                  aria-label={`Thread menu: ${lane.name}`}
                  data-testid="thread-lane-menu"
                  onClick={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    onLaneMenu({ x: box.left, y: box.bottom + 2 });
                  }}
                >
                  <Icon name="chevronDown" size={12} />
                </button>
              ) : null}
            </span>
            <span className={styles.stats} data-testid="thread-stats">
              {lane.thread !== null
                ? describeStats(stats)
                : `${loose} ${loose === 1 ? "document" : "documents"}`}
            </span>
          </>
        )}
      </th>
      {columns.map((column) => {
        const cards = cellOf(column, lane.thread);
        return (
          <td
            key={column.key}
            className={styles.cell}
            data-empty={cards.length === 0 ? "" : undefined}
            data-testid="thread-cell"
          >
            {cards.length === 0 ? (
              <span className={styles.gap} />
            ) : (
              <ul className={styles.cards}>
                {cards.map((item) => (
                  <Card
                    key={item.rel}
                    item={item}
                    from={lane.thread}
                    renaming={renamingCard === item.path}
                    onRenamed={onCardRenamed}
                    onMenu={(at) => onCardMenu(at, item)}
                  />
                ))}
              </ul>
            )}
          </td>
        );
      })}
    </tr>
  );
}

function readDragged(raw: string): Dragged | null {
  try {
    const value = JSON.parse(raw) as Partial<Dragged>;
    if (typeof value.note !== "string") return null;
    return { note: value.note, from: typeof value.from === "string" ? value.from : null };
  } catch {
    return null;
  }
}

function Card({
  item,
  from,
  renaming,
  onRenamed,
  onMenu,
}: {
  item: BinderItem;
  from: string | null;
  renaming: boolean;
  onRenamed: () => void;
  onMenu: (at: Point) => void;
}) {
  const openTab = useTabsStore((s) => s.open);
  const selected = useSelected(noteRef(item.path));
  const synopsis = firstLine(item.synopsis);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard selects with the arrow keys and opens with ⌘↩ (desk/commands)
    <li
      className={styles.card}
      {...selectable(noteRef(item.path), selected)}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest("input, [aria-haspopup]")) openTab(item.path);
      }}
      data-out={item.include ? undefined : ""}
      data-rel={item.rel}
      data-path={item.path}
      data-testid="thread-card"
      onContextMenu={(e) => {
        if ((e.target as Element).closest("input")) return;
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {renaming ? (
        <RenameField
          item={item}
          testId="thread-card-rename"
          className={styles.cardRename}
          onDone={onRenamed}
        />
      ) : (
        <button
          type="button"
          className={styles.cardOpen}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ note: item.path, from }));
            e.dataTransfer.effectAllowed = "move";
          }}
          title={`${item.name} — double-click to open`}
          aria-pressed={selected}
        >
          <span className={styles.cardName}>{item.name}</span>
          {synopsis ? <span className={styles.synopsis}>{synopsis}</span> : null}
        </button>
      )}
      {/* The same menu a card has on the Corkboard and a row has in the Binder. */}
      <CardMenuButton item={item} testId="thread-card-menu" onOpen={onMenu} />
    </li>
  );
}
