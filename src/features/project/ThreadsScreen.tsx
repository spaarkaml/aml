import { confirm } from "@tauri-apps/plugin-dialog";
import { type CSSProperties, type DragEvent, useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useTabsStore } from "@/features/tabs/store";
import type { BinderItem } from "@/ipc";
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
  toggleThread,
} from "./threads";

const DRAG_TYPE = "application/x-aml-thread";

/** What a dragged card carries: the document, and the lane it was picked up from. */
interface Dragged {
  note: string;
  from: string | null;
}

interface Point {
  x: number;
  y: number;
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
 */
export function ThreadsScreen() {
  const project = useProjectStore((s) => s.project);
  const setThreads = useProjectStore((s) => s.setThreads);
  const noteThreads = useProjectStore((s) => s.noteThreads);
  const renameThread = useProjectStore((s) => s.renameThread);
  const [laneMenu, setLaneMenu] = useState<(Point & { items: MenuItem[] }) | null>(null);
  const [cardMenu, setCardMenu] = useState<(Point & { note: string }) | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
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
              <col key={c.head.rel} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={styles.corner}>
                Thread
              </th>
              {columns.map((c) => (
                <th
                  key={c.head.rel}
                  scope="col"
                  className={styles.column}
                  title={c.head.name}
                  data-testid="thread-column"
                >
                  {c.head.name}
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
                canTag={threads.length > 0}
                renaming={lane.thread !== null && renaming === lane.thread}
                onRename={(to) => {
                  setRenaming(null);
                  if (lane.thread !== null && to && to !== lane.thread) {
                    void renameThread(lane.thread, to);
                  }
                }}
                onLaneMenu={(at) => {
                  if (lane.thread !== null) setLaneMenu({ ...at, items: laneItems(lane.thread) });
                }}
                onCardMenu={(at, item) => setCardMenu({ ...at, note: item.path })}
                onDrop={(dragged) => drop(dragged, lane.thread)}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.add}>
        {adding ? (
          <NameField
            initial=""
            label="Name the new thread"
            onDone={(name) => (name ? add(name) : setAdding(false))}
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
        <TickMenu
          at={cardMenu}
          threads={threads}
          on={menuItem.threads}
          label={`Threads of ${menuItem.name}`}
          onToggle={(thread) =>
            void noteThreads(menuItem.path, toggleThread(menuItem.threads, thread))
          }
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
  /** False while there are no threads, when a card's menu would have nothing in it. */
  canTag: boolean;
  renaming: boolean;
  onRename: (to: string) => void;
  onLaneMenu: (at: Point) => void;
  onCardMenu: (at: Point, item: BinderItem) => void;
  onDrop: (dragged: Dragged) => void;
}

function LaneRow({
  lane,
  columns,
  colour,
  canTag,
  renaming,
  onRename,
  onLaneMenu,
  onCardMenu,
  onDrop,
}: LaneRowProps) {
  const [over, setOver] = useState(false);
  const stats = threadStats(columns, lane.thread);
  const loose = columns.reduce((n, c) => n + cellOf(c, null).length, 0);

  return (
    <tr
      className={styles.lane}
      style={colour ? ({ "--lane-tint": colour } as CSSProperties) : undefined}
      data-over={over ? "" : undefined}
      data-thread={lane.thread ?? ""}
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
      <th
        scope="row"
        className={styles.laneHead}
        onContextMenu={(e) => {
          if (lane.thread === null) return;
          e.preventDefault();
          onLaneMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {renaming ? (
          <NameField initial={lane.name} label={`Rename ${lane.name}`} onDone={onRename} />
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
            key={column.head.rel}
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
                    canTag={canTag}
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
  canTag,
  onMenu,
}: {
  item: BinderItem;
  from: string | null;
  canTag: boolean;
  onMenu: (at: Point) => void;
}) {
  const openTab = useTabsStore((s) => s.open);
  const synopsis = firstLine(item.synopsis);

  return (
    <li
      className={styles.card}
      data-out={item.include ? undefined : ""}
      data-rel={item.rel}
      data-testid="thread-card"
      onContextMenu={(e) => {
        if (!canTag) return;
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <button
        type="button"
        className={styles.cardOpen}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ note: item.path, from }));
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => openTab(item.path)}
        title={`Open ${item.name}`}
      >
        <span className={styles.cardName}>{item.name}</span>
        {synopsis ? <span className={styles.synopsis}>{synopsis}</span> : null}
      </button>
      {canTag ? (
        <button
          type="button"
          className={styles.more}
          aria-haspopup="menu"
          aria-label={`Threads of ${item.name}`}
          data-testid="thread-card-menu"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onMenu({ x: box.left, y: box.bottom + 2 });
          }}
        >
          <Icon name="chevronDown" size={11} />
        </button>
      ) : null}
    </li>
  );
}

/** A thread's name, typed in place: Enter or leaving the field keeps it, Escape does not. */
function NameField({
  initial,
  label,
  onDone,
}: {
  initial: string;
  label: string;
  onDone: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (name: string) => {
    if (done.current) return;
    done.current = true;
    onDone(name.trim());
  };

  return (
    <input
      ref={ref}
      className={styles.name}
      value={value}
      placeholder="Thread name"
      aria-label={label}
      data-testid="thread-name-input"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          // An empty name is "leave it as it was" to both callers.
          finish("");
        }
      }}
    />
  );
}

/**
 * Every thread with a tick against the ones this document is on — how one document is put
 * on two. The Browser's own menu has no ticked items, so this is that menu with one more
 * column; it closes the same ways.
 */
function TickMenu({
  at,
  threads,
  on,
  label,
  onToggle,
  onClose,
}: {
  at: Point;
  threads: string[];
  on: string[];
  label: string;
  onToggle: (thread: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);

  // Keep the menu inside the window.
  const left = Math.min(at.x, window.innerWidth - 220);
  const top = Math.max(0, Math.min(at.y, window.innerHeight - threads.length * 28 - 16));

  return (
    <div
      ref={ref}
      className={styles.menu}
      role="menu"
      aria-label={label}
      style={{ left, top }}
      data-testid="thread-menu"
    >
      {threads.map((thread) => {
        const ticked = on.includes(thread);
        return (
          <button
            key={thread}
            type="button"
            role="menuitemcheckbox"
            aria-checked={ticked}
            className={styles.menuItem}
            onClick={() => {
              onClose();
              onToggle(thread);
            }}
          >
            <span className={styles.tick}>{ticked ? <Icon name="check" size={12} /> : null}</span>
            <span className={styles.menuLabel}>{thread}</span>
          </button>
        );
      })}
    </div>
  );
}
