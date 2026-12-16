import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import { InlineField } from "@/app/ui/InlineField";
import { selectable, useSelected } from "@/features/desk/pick";
import { noteRef } from "@/features/desk/selection";
import { useTabsStore } from "@/features/tabs/store";
import { useTypesStore } from "@/features/types/store";
import type { BinderItem } from "@/ipc";
import { CardMenu, CardMenuButton, type Point, RenameField } from "./CardMenu";
import { cardColours, colourValue } from "./ColourBy";
import styles from "./Corkboard.module.css";
import { ALL_LOOSE, type Group, groupsOf, LOOSE, valuesOf } from "./project";
import { type ColourBy, useProjectStore } from "./store";

const DRAG_TYPE = "application/x-aml-binder";

/** The group at the foot of the Corkboard: documents in no part, after everything else. */
const LAST = "loose:end";

/**
 * The Corkboard (WP-5.3): one card per document, grouped by part, in Binder order — moving a
 * card moves the document, because there is only one order and the Binder is it.
 *
 * A card's synopsis, Type and status are the note's own front matter (ADR-004), so what is
 * typed here is legible in the file, in the Properties panel and to anything else that reads
 * markdown. The Corkboard holds nothing of its own.
 *
 * It is also where cards are made. Every group ends in a quiet "+ Card" that becomes a name
 * field: Enter makes the document at the end of that group and leaves the field ready for
 * the next, so ten scenes are ten names and ten Enters and the Corkboard is never left.
 *
 * It is a lens of the Desk (WP-5.12): a click selects a card, and a double-click opens its
 * document on the Page. What the cards are coloured by is chosen in the path bar (`ColourBy`).
 */
export function Corkboard() {
  const project = useProjectStore((s) => s.project);
  const colourBy = useProjectStore((s) => s.colourBy);
  const [menu, setMenu] = useState<(Point & { path: string }) | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const statuses = useId();
  const types = useTypesStore((s) => s.list);
  const groups = groupsOf(project);
  const colours = cardColours(project, colourBy, types);

  if (!project) return null;

  // There is always somewhere at the foot to put a card that belongs to no part — in an
  // empty Project it is the only group there is. It keeps one key whether or not anything
  // is in it yet, so the name field in it survives the first card it makes.
  const sections = groups.map((group, i) => ({
    key: group.part
      ? `part:${group.part.rel}`
      : i === groups.length - 1
        ? LAST
        : `loose:${group.items[0]?.rel ?? i}`,
    group,
  }));
  if (sections[sections.length - 1]?.key !== LAST) {
    const name = groups.length > 0 ? LOOSE : ALL_LOOSE;
    sections.push({ key: LAST, group: { part: null, name, items: [], words: 0 } });
  }
  const menuItem = menu ? project.binder.find((i) => i.path === menu.path) : undefined;

  return (
    <div className={styles.board} data-testid="corkboard">
      {groups.length === 0 ? (
        <p className={styles.empty}>No documents in this Project yet. Name the first card.</p>
      ) : null}
      {sections.map(({ key, group }) => (
        <Section
          key={key}
          group={group}
          adding={adding === key}
          setAdding={(on) => setAdding(on ? key : null)}
        >
          {group.items.map((item) => (
            <Card
              key={item.rel}
              item={item}
              colourBy={colourBy}
              colours={colours}
              statuses={statuses}
              renaming={renaming === item.path}
              onRenamed={() => setRenaming(null)}
              onMenu={(at) => setMenu({ ...at, path: item.path })}
            />
          ))}
        </Section>
      ))}

      {/* What a status offers while it is typed: the ones this Project already has. */}
      <datalist id={statuses} data-testid="corkboard-statuses">
        {valuesOf(project, "status").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>

      {menu && menuItem ? (
        <CardMenu
          at={menu}
          item={menuItem}
          onRename={() => setRenaming(menuItem.path)}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}

/** One part's cards, or the cards in no part, ending in the way to add another. */
function Section({
  group,
  adding,
  setAdding,
  children,
}: {
  group: Group;
  adding: boolean;
  setAdding: (on: boolean) => void;
  children: ReactNode;
}) {
  const addDocument = useProjectStore((s) => s.addDocument);
  const nest = useProjectStore((s) => s.nest);
  const [over, setOver] = useState(false);
  const part = group.part;

  // A part takes a card dropped anywhere on it that is not another card: its heading, the
  // space after its last card — and all of it when it has no cards, which used to make an
  // empty part somewhere nothing could be dragged to.
  const offCards = (e: DragEvent<HTMLElement>) =>
    part !== null &&
    e.dataTransfer.types.includes(DRAG_TYPE) &&
    !(e.target as Element).closest("[data-path]");

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop zone for a dragged card; the keyboard's way to move one is the Binder
    <section
      className={styles.group}
      data-over={over ? "" : undefined}
      data-testid={`corkboard-group-${part?.rel ?? ""}`}
      onDragOver={(e) => {
        const here = offCards(e);
        if (here) e.preventDefault();
        setOver(here);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!part || !offCards(e)) return;
        e.preventDefault();
        const from = e.dataTransfer.getData(DRAG_TYPE);
        if (from) void nest(from, part.rel);
      }}
    >
      <h3 className={styles.partName}>
        {group.name}
        {part || group.items.length > 0 ? (
          <span className={styles.partWords}>
            {group.words.toLocaleString("en-AU")} {group.words === 1 ? "word" : "words"}
          </span>
        ) : null}
      </h3>
      <ul className={styles.cards}>
        {children}
        <li className={styles.add}>
          {adding ? (
            <InlineField
              keepOpen
              placeholder="Name the card"
              label={`Name a new card in ${group.name}`}
              testId="new-card-name"
              onCommit={async (name) => {
                // In no part, the card goes after the loose documents it was added among.
                await addDocument(name, part?.rel ?? "", group.items[0]?.rel);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button
              type="button"
              className={styles.addButton}
              onClick={() => setAdding(true)}
              data-testid={`add-card-${part?.rel ?? ""}`}
            >
              <Icon name="plus" size={12} />
              Card
            </button>
          )}
        </li>
      </ul>
    </section>
  );
}

function Card({
  item,
  colourBy,
  colours,
  statuses,
  renaming,
  onRenamed,
  onMenu,
}: {
  item: BinderItem;
  colourBy: ColourBy;
  colours: Map<string, string>;
  /** The id of the `<datalist>` of statuses already in use. */
  statuses: string;
  renaming: boolean;
  onRenamed: () => void;
  onMenu: (at: Point) => void;
}) {
  const openTab = useTabsStore((s) => s.open);
  const card = useProjectStore((s) => s.card);
  const cell = useProjectStore((s) => s.cell);
  const drop = useProjectStore((s) => s.drop);
  const selected = useSelected(noteRef(item.path));
  const [over, setOver] = useState<"before" | "after" | null>(null);
  const tint = colours.get(colourValue(item, colourBy)) ?? null;

  return (
    <li
      className={styles.card}
      style={tint ? { ["--card-tint" as string]: tint } : undefined}
      {...selectable(noteRef(item.path), selected)}
      // Opening is deliberate: a click only selects, so looking at a card costs nothing.
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest("input, textarea, [aria-haspopup]")) openTab(item.path);
      }}
      data-tinted={tint ? "" : undefined}
      data-out={item.include ? undefined : ""}
      data-over={over ?? undefined}
      data-path={item.path}
      data-testid={`card-${item.rel}`}
      // Not while its name is being typed: dragging across the field is selecting text.
      draggable={!renaming}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, item.rel);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e: DragEvent<HTMLLIElement>) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        setOver(e.clientX - box.left < box.width / 2 ? "before" : "after");
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        const from = e.dataTransfer.getData(DRAG_TYPE);
        const before = over === "before";
        setOver(null);
        if (from) void drop(from, item.rel, before);
      }}
      onContextMenu={(e) => {
        // In the synopsis and the two words under it, a right-click is about the text.
        if ((e.target as Element).closest("input, textarea")) return;
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <div className={styles.cardHead}>
        {renaming ? (
          <RenameField
            item={item}
            testId="card-rename"
            className={styles.cardRename}
            onDone={onRenamed}
          />
        ) : (
          <button
            type="button"
            className={styles.cardTitle}
            title={`${item.name} — double-click to open`}
            aria-pressed={selected}
          >
            {item.name}
          </button>
        )}
        <CardMenuButton item={item} testId="corkboard-card-menu" onOpen={onMenu} />
      </div>
      <Synopsis item={item} onSave={(synopsis) => void card(item.path, { synopsis })} />
      <div className={styles.foot}>
        <TypeChip item={item} onSave={(type) => void cell(item.path, "type", type)} />
        <Chip
          value={item.status}
          placeholder="Status"
          list={statuses}
          testId={`status-${item.rel}`}
          onSave={(status) => void card(item.path, { status })}
        />
        <span className={styles.words}>{item.words.toLocaleString("en-AU")}</span>
      </div>
    </li>
  );
}

/** The synopsis, saved when you leave the card — one write per edit, not per keystroke. */
function Synopsis({ item, onSave }: { item: BinderItem; onSave: (value: string) => void }) {
  const [value, setValue] = useState(item.synopsis);
  const dirty = useRef(false);

  // A card re-read from disk (a sync, another device) wins over what is not being typed.
  useEffect(() => {
    if (!dirty.current) setValue(item.synopsis);
  }, [item.synopsis]);

  return (
    <textarea
      className={styles.synopsis}
      value={value}
      placeholder="What happens here…"
      aria-label={`Synopsis of ${item.name}`}
      data-testid={`synopsis-${item.rel}`}
      onChange={(e) => {
        dirty.current = true;
        setValue(e.target.value);
      }}
      onBlur={() => {
        dirty.current = false;
        if (value !== item.synopsis) onSave(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          dirty.current = false;
          setValue(item.synopsis);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function Chip({
  value,
  placeholder,
  list,
  testId,
  onSave,
}: {
  value: string;
  placeholder: string;
  /** The id of the `<datalist>` of values already in use. */
  list: string;
  testId: string;
  onSave: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setText(value);
  }, [value]);

  return (
    <input
      className={styles.chip}
      value={text}
      placeholder={placeholder}
      aria-label={placeholder}
      list={list}
      data-testid={testId}
      size={Math.max(placeholder.length, text.length || 1)}
      onChange={(e) => {
        dirty.current = true;
        setText(e.target.value);
      }}
      onBlur={() => {
        dirty.current = false;
        if (text !== value) onSave(text);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          dirty.current = false;
          setText(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/**
 * A card's Type: a choice among the Types the Folio has, in the colour each has everywhere
 * else. Chosen rather than typed because a Type is the id a Template and a View look for, so
 * a spelling of one's own would be a Type nothing knows.
 */
function TypeChip({ item, onSave }: { item: BinderItem; onSave: (type: string) => void }) {
  const types = useTypesStore((s) => s.list);
  const known = types.find((t) => t.id === item.noteType);
  return (
    <select
      className={styles.chip}
      value={item.noteType}
      aria-label={`Type of ${item.name}`}
      style={known ? { ["--type" as string]: known.colour } : undefined}
      data-testid={`type-${item.rel}`}
      onChange={(e) => onSave(e.target.value)}
    >
      <option value="">No type</option>
      {/* A hand-typed Type the Folio has never seen is still shown, not silently dropped. */}
      {item.noteType && !known ? <option value={item.noteType}>{item.noteType}</option> : null}
      {types.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}
