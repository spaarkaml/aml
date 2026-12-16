import type { FocusEvent, MouseEvent } from "react";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { type Box, type Direction, step } from "./moves";
import type { Ref } from "./selection";
import { useDeskStore } from "./store";

/**
 * Selecting by hand and by arrow key (WP-5.12).
 *
 * Anything that stands for a Note, a Thread or a part says so with `data-ref`, and that is
 * the whole of what a lens has to do to take part: `selectable(ref)` gives it the attributes
 * and the handlers, and the arrow keys find their way between whatever carries a `data-ref`
 * by where it is on screen (`moves.ts`).
 */

/**
 * The element the selection was last put on. A document on two Threads has two cards with
 * one reference; this is what says which of them the next arrow starts from.
 */
let last: HTMLElement | null = null;

/** What a click on these is about is the control itself, not the card it sits on. */
export const OWN =
  'input, textarea, select, a, [aria-haspopup="menu"], [role="menu"], [data-own-click]';

const isField = (el: Element) => el.matches("input, textarea, select");

/** A click: this alone — or, with ⇧ or ⌘ held, this as well, or not this after all. */
export function pick(ref: Ref, e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): void {
  const desk = useDeskStore.getState();
  if (e.shiftKey || e.metaKey || e.ctrlKey) desk.toggle(ref);
  else desk.select(ref);
}

/**
 * The attributes and handlers of something selectable. `selected` is passed in rather than
 * read here so the element re-renders from the store the way the rest of it does.
 */
export function selectable(ref: Ref, selected: boolean) {
  return {
    "data-ref": ref,
    "data-selected": selected ? "" : undefined,
    onClick: (e: MouseEvent<HTMLElement>) => {
      if ((e.target as Element).closest(OWN)) return;
      last = e.currentTarget;
      pick(ref, e);
    },
    // Typing in a card's field is working on that card: it is selected, so the Context panel
    // shows the same Note the field is editing. Never a toggle — ⇧-click in text selects text.
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (!isField(e.target as Element)) return;
      last = e.currentTarget;
      const desk = useDeskStore.getState();
      if (!desk.selection.includes(ref)) desk.select(ref);
    },
  };
}

/**
 * The element the selection was last put on, when it still stands for the newest thing
 * selected: the card the ⌥-arrows in Threads move, where one document has a card in each of
 * its lanes.
 */
export function lastPicked(): HTMLElement | null {
  const cursor = useDeskStore.getState().selection.at(-1);
  return last?.isConnected && last.dataset.ref === cursor ? last : null;
}

/** Whether `ref` is selected, for a component. */
export function useSelected(ref: Ref): boolean {
  return useDeskStore((s) => s.selection.includes(ref));
}

/**
 * Where the arrow keys move: the list the keyboard is in (`data-desk-scope` — the Binder),
 * or failing that the lens.
 */
function scope(): Element | null {
  const focused = document.activeElement?.closest("[data-desk-scope]");
  return focused ?? document.querySelector("[data-desk-lens]");
}

const onScreen = (el: HTMLElement) => el.getClientRects().length > 0;

/**
 * Moves the selection one step in `direction`, or — extending — takes the next thing in as
 * well. Returns whether there was anywhere to go.
 */
export function moveSelection(direction: Direction, extend: boolean): boolean {
  const within = scope();
  if (!within) return false;
  // The Whiteboard's cards are in a drawing, not in the page: the stage knows where they are,
  // and the Desk's selection follows it (`boardSync.ts`).
  if (within.getAttribute("data-desk-lens") === "whiteboard") {
    useWhiteboardStore.getState().step(direction);
    return true;
  }
  const els = [...within.querySelectorAll<HTMLElement>("[data-ref]")].filter(onScreen);
  const desk = useDeskStore.getState();
  const cursor = desk.selection.at(-1) ?? null;
  // Start from the very element last touched when it still stands for the cursor; else from
  // the first thing here that does; else from nowhere, and the arrow lands on the first.
  let from = last && last.dataset.ref === cursor ? els.indexOf(last) : -1;
  if (from === -1 && cursor !== null) from = els.findIndex((el) => el.dataset.ref === cursor);
  const boxes: Box[] = els.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      ref: el.dataset.ref ?? "",
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
    };
  });
  const to = step(boxes, from === -1 ? null : from, direction);
  const target = to === null ? undefined : els[to];
  const ref = target?.dataset.ref;
  if (!target || !ref) return false;
  if (extend) desk.extend(cursor, ref);
  else desk.select(ref);
  last = target;
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

/** Brings whatever is selected into view in the lens: after a change of lens, on arriving. */
export function revealSelection(): void {
  const cursor = useDeskStore.getState().selection.at(-1);
  if (!cursor) return;
  const lens = document.querySelector("[data-desk-lens]");
  const el = [...(lens?.querySelectorAll<HTMLElement>("[data-ref]") ?? [])].find(
    (candidate) => candidate.dataset.ref === cursor,
  );
  el?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * ⌘A: everything the lens shows, selected. Read from what is on screen like the arrow keys
 * are, so every lens answers without being asked — a card, a row, a lane's head; each once,
 * however many places show it. The last one in reading order is the cursor the arrows go on from.
 */
export function selectEverything(): boolean {
  const lens = document.querySelector("[data-desk-lens]");
  const refs = [...(lens?.querySelectorAll<HTMLElement>("[data-ref]") ?? [])]
    .filter(onScreen)
    .map((el) => el.dataset.ref ?? "")
    .filter((ref, i, all) => ref !== "" && all.indexOf(ref) === i);
  if (refs.length === 0) return false;
  useDeskStore.getState().selectOnly(refs);
  return true;
}
