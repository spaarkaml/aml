import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { useFolioStore } from "@/features/folio/store";
import { useTabsStore } from "@/features/tabs/store";
import type { BinderItem } from "@/ipc";
import styles from "./CardMenu.module.css";
import { useProjectStore } from "./store";
import { toggleThread } from "./threads";

export interface Point {
  x: number;
  y: number;
}

interface Props {
  at: Point;
  item: BinderItem;
  /** Puts the surface's own name field on this item: each one renames where it stands. */
  onRename: () => void;
  /** Only where a part can be added to in place — the Binder. */
  onAdd?: (kind: "note" | "folder") => void;
  onClose: () => void;
}

/**
 * What can be done to a Binder item, wherever it is shown: a row in the Binder, a card on the
 * Corkboard, a card on a thread. It is one menu so that it is the same menu — the same things
 * in the same order under the same words — because a card that can be renamed here and not
 * there teaches you to stop looking.
 *
 * A document: Open, Rename, Threads, in or out of the compile, Trash. A part has no text to
 * open and is on no thread, so it loses those two and gains the two things only a part can
 * be given: a document and a part inside it.
 */
export function CardMenu({ at, item, onRename, onAdd, onClose }: Props) {
  const threads = useProjectStore((s) => s.project?.threads ?? []);
  const include = useProjectStore((s) => s.include);
  const noteThreads = useProjectStore((s) => s.noteThreads);
  const refresh = useProjectStore((s) => s.refresh);
  const trash = useFolioStore((s) => s.trash);
  const openTab = useTabsStore((s) => s.open);
  const ref = useRef<HTMLDivElement>(null);
  const sub = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  const [place, setPlace] = useState<Point>(at);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [flip, setFlip] = useState(false);
  const [lift, setLift] = useState(0);
  const isNote = item.kind === "note";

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

  // Keep the menu inside the window, measured rather than guessed: its height depends on
  // what the item is.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setPlace({
      x: Math.max(0, Math.min(at.x, window.innerWidth - box.width - 8)),
      y: Math.max(0, Math.min(at.y, window.innerHeight - box.height - 8)),
    });
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [at.x, at.y]);

  // The threads open beside the menu, on whichever side has the room, and are lifted by
  // however much of them would otherwise be below the window.
  useLayoutEffect(() => {
    if (!threadsOpen) {
      setLift(0);
      return;
    }
    const menu = ref.current?.getBoundingClientRect();
    const list = sub.current?.getBoundingClientRect();
    if (!menu || !list) return;
    setFlip(menu.right + list.width + 8 > window.innerWidth);
    setLift(Math.max(0, list.bottom + 8 - window.innerHeight));
    // Opened from the keyboard, the caret goes in with it; opened by the pointer, it stays.
    if (byKey.current) sub.current?.querySelector<HTMLButtonElement>("button")?.focus();
    byKey.current = false;
  }, [threadsOpen]);

  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <div
      ref={ref}
      className={styles.menu}
      role="menu"
      aria-label={item.name}
      style={{ left: place.x, top: place.y }}
      data-testid="card-menu"
    >
      {isNote ? (
        <button
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={run(() => openTab(item.path))}
        >
          Open
        </button>
      ) : onAdd ? (
        <>
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            onClick={run(() => onAdd("note"))}
          >
            New Document
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            onClick={run(() => onAdd("folder"))}
          >
            New Part
          </button>
        </>
      ) : null}
      <button type="button" role="menuitem" className={styles.item} onClick={run(onRename)}>
        Rename
      </button>
      {isNote ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: hovering the row opens its list, as a submenu does; the button inside is the control
        <div
          className={styles.parent}
          onMouseEnter={() => threads.length > 0 && setThreadsOpen(true)}
          onMouseLeave={() => setThreadsOpen(false)}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            aria-haspopup="menu"
            aria-expanded={threadsOpen}
            // With no threads there is nothing to tick; the Threads screen is where one is
            // named, and saying so beats a list with nothing in it.
            disabled={threads.length === 0}
            title={threads.length === 0 ? "Name a thread on the Threads screen first" : undefined}
            // Opens and never shuts: the pointer arriving has usually opened it already, and
            // a click that then closed it would be the menu flinching.
            onClick={() => setThreadsOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
                const first = sub.current?.querySelector<HTMLButtonElement>("button");
                if (first) first.focus();
                else byKey.current = true;
                setThreadsOpen(true);
              }
              if (e.key === "ArrowLeft") setThreadsOpen(false);
            }}
          >
            <span className={styles.label}>Threads</span>
            <Icon name="chevronRight" size={12} />
          </button>
          {threadsOpen ? (
            <div
              ref={sub}
              className={styles.sub}
              role="menu"
              aria-label={`Threads of ${item.name}`}
              style={{ marginTop: -lift }}
              data-flip={flip ? "" : undefined}
              data-testid="thread-menu"
            >
              {threads.map((thread) => {
                const ticked = item.threads.includes(thread);
                return (
                  <button
                    key={thread}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={ticked}
                    className={styles.item}
                    // The menu stays: putting one document on two threads is two ticks, and
                    // the tick itself is the answer to "did that work".
                    onClick={() => void noteThreads(item.path, toggleThread(item.threads, thread))}
                  >
                    <span className={styles.tick}>
                      {ticked ? <Icon name="check" size={12} /> : null}
                    </span>
                    <span className={styles.label}>{thread}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        role="menuitem"
        className={styles.item}
        onClick={run(() => void include(item.rel, !item.include))}
      >
        {item.include ? "Leave out of the compile" : "Include in the compile"}
      </button>
      <button
        type="button"
        role="menuitem"
        className={styles.itemDanger}
        onClick={run(() => void trash(item.path).then(() => refresh()))}
      >
        Move to Trash…
      </button>
    </div>
  );
}

/** The button that opens the menu from a card, for anyone who would not think to right-click. */
export function CardMenuButton({
  item,
  testId,
  className,
  onOpen,
}: {
  item: BinderItem;
  testId: string;
  className?: string | undefined;
  onOpen: (at: Point) => void;
}) {
  return (
    <button
      type="button"
      className={className ? `${styles.more} ${className}` : styles.more}
      aria-haspopup="menu"
      aria-label={`Menu for ${item.name}`}
      data-testid={testId}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onOpen({ x: box.left, y: box.bottom + 2 });
      }}
    >
      <Icon name="chevronDown" size={12} />
    </button>
  );
}

/**
 * A Binder item's name, typed over where it stands. The Binder, the Corkboard and a thread
 * each put this where their own name was; what a rename *does* — links following, the place
 * in the Binder kept — is the same because it is this.
 */
export function RenameField({
  item,
  testId,
  className,
  onDone,
}: {
  item: BinderItem;
  testId: string;
  className?: string | undefined;
  onDone: () => void;
}) {
  const renameItem = useProjectStore((s) => s.renameItem);
  return (
    <InlineField
      initial={item.name}
      label={`Rename ${item.name}`}
      testId={testId}
      className={className}
      onCommit={async (name) => {
        onDone();
        await renameItem(item, name);
      }}
      onCancel={onDone}
    />
  );
}
