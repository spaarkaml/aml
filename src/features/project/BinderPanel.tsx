import { type DragEvent, type KeyboardEvent, useEffect, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { selectable, useSelected } from "@/features/desk/pick";
import { noteRef, partRef } from "@/features/desk/selection";
import { deskShown, useDeskShown } from "@/features/desk/shown";
import { useEditorStore } from "@/features/editor/store";
import { useBrowserStore } from "@/features/folio/browserStore";
import { goToScreen, showProject } from "@/features/navigation/screens";
import { useTabsStore } from "@/features/tabs/store";
import { WhiteboardsButton } from "@/features/whiteboard/WhiteboardsButton";
import type { BinderItem } from "@/ipc";
import styles from "./BinderPanel.module.css";
import { CardMenu, type Point, RenameField } from "./CardMenu";
import { binderWith, isWithinRel } from "./project";
import { useProjectStore } from "./store";

const DRAG_TYPE = "application/x-aml-binder";
/** Where in a row a drop lands: the outer thirds reorder, a folder's middle nests. */
type Band = "before" | "into" | "after";

/** What is being named in place: a new document or part, at the end of `parent` ("" = the top). */
interface Adding {
  kind: "note" | "folder";
  parent: string;
}

/**
 * The Binder (WP-5.2): the Project's documents in reading order, which is the order a
 * compile will use. It replaces the Folio tree in the Browser while a Project is open —
 * inside a book the whole Folio is noise — and the header is the way back out.
 *
 * On the Page a row opens its document. On the Desk (WP-5.12) the Binder is one more view of
 * the same Project the lens is showing, so a row selects — ⇧ or ⌘ for several, the arrow
 * keys to move — and a double-click opens.
 */
interface BinderProps {
  /** The Browser's find: only what is named so. */
  filter?: string;
  /**
   * The Folio tree is shown beside the Binder, so a name asked for that is not one of its rows
   * is on a row of that tree and is not to be abandoned here.
   */
  folioBelow?: boolean;
}

export function BinderPanel({ filter = "", folioBelow = false }: BinderProps) {
  const project = useProjectStore((s) => s.project);
  const desk = useDeskShown();
  const leave = useProjectStore((s) => s.leave);
  const addBible = useProjectStore((s) => s.addBible);
  const addDocument = useProjectStore((s) => s.addDocument);
  const addPart = useProjectStore((s) => s.addPart);
  const refresh = useProjectStore((s) => s.refresh);
  const openTab = useTabsStore((s) => s.open);
  // The Binder is the Browser while a Project is open, so the rename the Browser is asked
  // for — F2, a new `Untitled` note — is shown here, on the row it names.
  const renaming = useBrowserStore((s) => s.renaming);
  const startRename = useBrowserStore((s) => s.startRename);
  const [menu, setMenu] = useState<(Point & { path: string }) | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);

  // A note made a moment ago (⌘N) is in the folder before the Binder has re-read it. Its row
  // is drawn at once all the same: the name field on it has to have the caret before the
  // editor opening behind it looks for somewhere to put its own, and a re-read is a round
  // trip too late for that.
  const all = project && renaming ? binderWith(project, renaming) : (project?.binder ?? []);
  // The Browser's find (WP-5.12) narrows the list to what is named so; a part stays while
  // anything in it is.
  const query = filter.trim().toLowerCase();
  const named = (name: string) => name.toLowerCase().includes(query);
  const rows = query
    ? all.filter(
        (item) =>
          named(item.name) ||
          (item.kind === "folder" &&
            all.some((i) => i.rel !== item.rel && isWithinRel(i.rel, item.rel) && named(i.name))),
      )
    : all;
  const shown = renaming !== null && rows.some((i) => i.path === renaming);
  const known = renaming !== null && !!project?.binder.some((i) => i.path === renaming);
  const projectPath = project?.path ?? null;
  useEffect(() => {
    if (!renaming || known || !projectPath) return;
    let stale = false;
    void (async () => {
      if (shown) await refresh();
      if (stale || useBrowserStore.getState().renaming !== renaming) return;
      // Not a row here even now — it is outside this book, or in its story bible — so there
      // is nowhere for the field to be. A rename left asked-for and never shown would
      // otherwise wait for ever, and hold the note's auto-title back with it (WP-3.12).
      const now = useProjectStore.getState().project;
      if (!folioBelow && !now?.binder.some((i) => i.path === renaming)) startRename(null);
    })();
    return () => {
      stale = true;
    };
  }, [renaming, known, shown, projectPath, refresh, startRename, folioBelow]);

  if (!project) return null;

  const menuItem = menu ? project.binder.find((i) => i.path === menu.path) : undefined;
  // A new row is drawn where it will land: under the last thing in its part.
  const addAfter = adding?.parent
    ? rows.reduce((at, item, i) => (isWithinRel(item.rel, adding.parent) ? i : at), -1)
    : rows.length - 1;
  const addDepth = adding?.parent ? (rows.find((i) => i.rel === adding.parent)?.depth ?? 0) + 1 : 0;

  const field = adding ? (
    <li className={styles.row} key="binder-add">
      <InlineField
        // One field per thing being named: asking for a part while naming a document is a
        // new field, not the old one relabelled with half a name in it.
        key={`${adding.kind}:${adding.parent}`}
        placeholder={adding.kind === "note" ? "Name the document" : "Name the part"}
        label={adding.kind === "note" ? "Name the new document" : "Name the new part"}
        testId="add-to-binder"
        className={styles.rename}
        style={{ marginLeft: 6 + addDepth * 14 }}
        // On the Desk the Binder is a list beside the planning, and a list is added to more
        // than once. On the Page a new document is for writing in: it is named, and then
        // it is opened.
        keepOpen={adding.kind === "folder" || desk}
        onCommit={async (name) => {
          if (adding.kind === "folder") {
            await addPart(name, adding.parent);
            return;
          }
          const stay = deskShown();
          if (!stay) setAdding(null);
          const path = await addDocument(name, adding.parent);
          if (path && !stay) openTab(path);
        }}
        onCancel={() => setAdding(null)}
      />
    </li>
  ) : null;

  return (
    <div className={styles.binder} data-testid="binder">
      <div className={styles.head}>
        <button
          type="button"
          className={styles.back}
          onClick={leave}
          title="Back to the whole Folio"
          data-testid="binder-leave"
        >
          <Icon name="chevronLeft" size={13} />
          Folio
        </button>
        <button
          type="button"
          className={styles.title}
          onClick={() => void showProject()}
          title="The Project on the Desk: its goal, its words and its threads"
          data-testid="binder-title"
        >
          <Icon name="book" size={13} />
          <span className={styles.titleText}>{project.title}</span>
        </button>
      </div>

      <div className={styles.toolbar}>
        <button
          type="button"
          onClick={() => setAdding({ kind: "note", parent: "" })}
          data-testid="binder-add-document"
        >
          + Document
        </button>
        <button
          type="button"
          onClick={() => setAdding({ kind: "folder", parent: "" })}
          data-testid="binder-add-part"
        >
          + Part
        </button>
      </div>
      {/* The ways to the Desk's lenses, from the Page. On the Desk this row is gone: the lens
          control in the top bar is the lenses, and the Browser's own sections are the story
          bible and the Whiteboards (WP-5.12). */}
      {desk ? null : (
        <div className={styles.toolbar}>
          <button
            type="button"
            onClick={() => void goToScreen("corkboard")}
            data-testid="open-corkboard"
          >
            Corkboard
          </button>
          <button
            type="button"
            onClick={() => void goToScreen("threads")}
            data-testid="open-threads"
          >
            Threads
          </button>
          {/* Nothing is seeded (WP-5.9): until a story bible is asked for, this is where to ask. */}
          {project.bible ? (
            <button
              type="button"
              onClick={() => void goToScreen("appearances")}
              data-testid="open-appearances"
            >
              Appearances
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void addBible()}
              title="Characters, places, factions and items as notes beside the manuscript, and where each turns up in it"
              data-testid="binder-bible-add"
            >
              + Story Bible
            </button>
          )}
          <WhiteboardsButton project={project.path} />
        </div>
      )}

      {rows.length === 0 && !adding ? (
        <p className={styles.empty}>
          {query
            ? "Nothing in the Binder is named that."
            : "Nothing in this Project yet. Add a document, or drop notes into its folder."}
        </p>
      ) : (
        <ul
          className={styles.rows}
          // With the keyboard in here, the arrow keys walk these rows, not the lens.
          data-desk-scope={desk ? "" : undefined}
          data-testid="binder-rows"
        >
          {addAfter === -1 ? field : null}
          {rows.flatMap((item, i) => [
            <Row
              key={item.rel}
              item={item}
              desk={desk}
              renaming={renaming === item.path}
              startRename={startRename}
              openMenu={(at) => setMenu({ ...at, path: item.path })}
            />,
            i === addAfter ? field : null,
          ])}
        </ul>
      )}
      {menu && menuItem ? (
        <CardMenu
          at={menu}
          item={menuItem}
          onRename={() => startRename(menuItem.path)}
          onAdd={(kind) => setAdding({ kind, parent: menuItem.rel })}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}

interface RowProps {
  item: BinderItem;
  /** On the Desk a row selects; on the Page it opens. */
  desk: boolean;
  renaming: boolean;
  startRename: (path: string | null) => void;
  openMenu: (at: Point) => void;
}

function Row({ item, desk, renaming, startRename, openMenu }: RowProps) {
  const openTab = useTabsStore((s) => s.open);
  const current = useEditorStore((s) => s.path === item.path);
  const ref = item.kind === "folder" ? partRef(item.rel) : noteRef(item.path);
  const selected = useSelected(ref);
  const include = useProjectStore((s) => s.include);
  const drop = useProjectStore((s) => s.drop);
  const nest = useProjectStore((s) => s.nest);
  const [band, setBand] = useState<Band | null>(null);
  const isFolder = item.kind === "folder";

  const bandOf = (e: DragEvent<HTMLElement>): Band => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    if (isFolder && y > 0.3 && y < 0.7) return "into";
    return y < 0.5 ? "before" : "after";
  };

  if (renaming) {
    return (
      <li className={styles.row}>
        <RenameField
          item={item}
          testId="binder-rename"
          className={styles.rename}
          onDone={() => startRename(null)}
        />
      </li>
    );
  }

  return (
    <li className={styles.row}>
      <button
        type="button"
        className={isFolder ? styles.part : styles.document}
        style={{ paddingLeft: 6 + item.depth * 14 }}
        draggable
        data-band={band ?? undefined}
        data-out={item.include ? undefined : ""}
        data-testid={`binder-${item.rel}`}
        // The Page marks the note being written; the Desk marks what is selected.
        aria-current={current && !desk ? "true" : undefined}
        {...(desk ? selectable(ref, selected) : {})}
        onDoubleClick={() => {
          if (desk && !isFolder) openTab(item.path);
        }}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, item.rel);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          setBand(bandOf(e));
        }}
        onDragLeave={() => setBand(null)}
        onDrop={(e) => {
          e.preventDefault();
          const from = e.dataTransfer.getData(DRAG_TYPE);
          const where = bandOf(e);
          setBand(null);
          if (!from) return;
          if (where === "into") void nest(from, item.rel);
          else void drop(from, item.rel, where === "before");
        }}
        {...(desk
          ? {}
          : {
              onClick: () => {
                if (!isFolder) openTab(item.path);
              },
            })}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "F2") {
            e.preventDefault();
            startRename(item.path);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <Icon name={isFolder ? "folder" : "file"} size={13} className={styles.kind} />
        <span className={styles.name}>{item.name}</span>
        {item.status ? <span className={styles.status}>{item.status}</span> : null}
        <span className={styles.words}>{item.words ? item.words.toLocaleString("en-AU") : ""}</span>
      </button>
      <button
        type="button"
        className={styles.include}
        aria-pressed={item.include}
        aria-label={`${item.include ? "In" : "Out of"} the compile: ${item.name}`}
        title={item.include ? "In the compile" : "Left out of the compile"}
        data-testid={`include-${item.rel}`}
        onClick={() => void include(item.rel, !item.include)}
      >
        <Icon name="check" size={11} />
      </button>
    </li>
  );
}
