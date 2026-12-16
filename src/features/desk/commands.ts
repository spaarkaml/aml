import type { Command } from "@/features/commands/registry";
import { openSelected } from "@/features/navigation/screens";
import { useProjectStore } from "@/features/project/store";
import { focusCapture } from "./CaptureField";
import { lensesFor, lensFor } from "./lenses";
import type { Direction } from "./moves";
import { peekAtText, spaceIsForPeek } from "./peek";
import { moveSelection, selectEverything } from "./pick";
import { deskShown } from "./shown";
import { useDeskStore } from "./store";

/**
 * The Desk's own keys (WP-5.12). Each is a registered command, so each can be rebound in the
 * Keyboard Shortcuts dialog like any other; `when` is what keeps them the Desk's — on the
 * Page the arrow keys and ⌘↩ are not these commands and are left alone.
 */

/**
 * Whether the Desk's keys apply: a lens is on screen, and no menu or dialog has the keyboard —
 * their arrow keys are their own.
 */
const atLens = () =>
  deskShown() &&
  document.querySelector("[data-desk-lens]") !== null &&
  document.querySelector('[role="menu"], [role="dialog"], [aria-modal="true"]') === null;

/** A field that is not the text: the editor is the one place ⌘↩ means "to the Page". */
const inPlainField = () => {
  const el = document.activeElement;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  );
};

const ARROWS: Array<{ direction: Direction; key: string; label: string }> = [
  { direction: "left", key: "arrowleft", label: "Left" },
  { direction: "right", key: "arrowright", label: "Right" },
  { direction: "up", key: "arrowup", label: "Up" },
  { direction: "down", key: "arrowdown", label: "Down" },
];

/**
 * Shows the nth lens this Project has (⌘1…⌘n on the Desk). Returns false when the Desk is
 * not in front, so the same keys can go on meaning "the nth tab" on the Page.
 */
export function goToLens(n: number): boolean {
  if (!deskShown()) return false;
  const lens = lensesFor(useProjectStore.getState().project)[n - 1];
  if (lens) useDeskStore.getState().setLens(lens.id);
  return true;
}

/** ⌥-arrow: the shown lens moves the selected thing, if it has a way to. */
function shiftSelection(direction: Direction): boolean {
  const project = useProjectStore.getState().project;
  return lensFor(project, useDeskStore.getState().lens)?.shift?.(direction) ?? false;
}

/** The next or the previous lens, going round (⌥⌘→ and ⌥⌘← on the Desk). */
export function cycleLens(offset: number): boolean {
  if (!deskShown()) return false;
  const project = useProjectStore.getState().project;
  const lenses = lensesFor(project);
  const at = lenses.findIndex(
    (lens) => lens.id === lensFor(project, useDeskStore.getState().lens)?.id,
  );
  const next = lenses[(at + offset + lenses.length) % lenses.length];
  if (next) useDeskStore.getState().setLens(next.id);
  return true;
}

export const DESK_COMMANDS: Command[] = [
  ...ARROWS.flatMap(({ direction, key, label }): Command[] => [
    {
      id: `desk.move.${direction}`,
      title: `Desk: Move Selection ${label}`,
      group: "Desk",
      shortcut: key,
      hidden: true,
      when: atLens,
      run: () => void moveSelection(direction, false),
    },
    {
      id: `desk.extend.${direction}`,
      title: `Desk: Extend Selection ${label}`,
      group: "Desk",
      shortcut: `shift+${key}`,
      hidden: true,
      when: atLens,
      run: () => void moveSelection(direction, true),
    },
  ]),
  ...ARROWS.map(
    ({ direction, key, label }): Command => ({
      id: `desk.shift.${direction}`,
      title: `Desk: Move It ${label}`,
      group: "Desk",
      shortcut: `alt+${key}`,
      hidden: true,
      when: atLens,
      run: () => void shiftSelection(direction),
    }),
  ),
  {
    id: "desk.selectAll",
    title: "Desk: Select Everything in the Lens",
    group: "Desk",
    shortcut: "mod+a",
    hidden: true,
    when: atLens,
    run: () => void selectEverything(),
  },
  {
    id: "desk.open",
    title: "Desk: Open on the Page",
    group: "Desk",
    shortcut: "mod+enter",
    // Global so that it works from the Note's text in the Context panel, where the caret goes
    // with it; in any other field ⌘↩ is the field's.
    global: true,
    when: () => atLens() && !inPlainField(),
    run: () => openSelected(),
  },
  {
    id: "desk.peek",
    title: "Desk: Peek at the Text",
    group: "Desk",
    shortcut: "space",
    when: () => atLens() && spaceIsForPeek(),
    run: () => peekAtText(!useDeskStore.getState().peek),
  },
  {
    id: "desk.capture",
    title: "Desk: Capture an Idea",
    group: "Desk",
    // ⌘N stays New Note; this is the field's own key, and it is rebindable like the rest.
    shortcut: "mod+shift+n",
    global: true,
    when: deskShown,
    run: () => void focusCapture(),
  },
  {
    id: "desk.clear",
    title: "Desk: Select Nothing",
    group: "Desk",
    when: deskShown,
    run: () => useDeskStore.getState().clear(),
  },
];
