import type { View } from "@/features/diagram/editing";
import { type Diagram, type DiagramNode, extent } from "@/features/diagram/model";
import { useFolioStore } from "@/features/folio/store";
import { cameraKey, useCamerasStore } from "@/features/whiteboard/cameras";
import { stageShown } from "@/features/whiteboard/focus";
import { below, centred, clear } from "@/features/whiteboard/spots";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import type { WhiteboardInfo } from "@/ipc";
import { anchorOf } from "./boardSelection";
import { useDeskStore, whiteboardKey } from "./store";

/**
 * Capture (WP-5.12 A): a line typed in the Desk's field is an idea on a Whiteboard, in every
 * lens. One destination, so there is nothing to learn: the Whiteboard last shown for this
 * Project, or — the first time — one called *Ideas*, made then and not before.
 *
 * The choices are pure functions so that where an idea goes can be tested without a stage;
 * `captureIdea` is what the field calls.
 */

/** What the Whiteboard made on first capture is called. */
export const IDEAS = "Ideas";

interface Point {
  x: number;
  y: number;
}

/**
 * Which Whiteboard captures go to: the one this device last showed for the Project if it
 * still exists, else the Project's most recently changed, else a new one. A Whiteboard that
 * was deleted since is simply not in `list`, so it is never chosen — and never made again.
 */
export function chooseWhiteboard(
  list: WhiteboardInfo[],
  remembered: string | undefined,
): { open: string } | { create: string } {
  const kept = list.find((w) => w.path === remembered);
  if (kept) return { open: kept.path };
  const newest = [...list].sort((a, b) => b.mtime - a.mtime)[0];
  return newest ? { open: newest.path } : { create: IDEAS };
}

/** Where the stage is looking when no stage is: what the camera last said, else the middle. */
export function viewCentre(doc: Diagram, view: View | undefined, size = { w: 900, h: 600 }): Point {
  if (view) return { x: (size.w / 2 - view.x) / view.scale, y: (size.h / 2 - view.y) / view.scale };
  const page = extent(doc);
  return { x: page.x + page.width / 2, y: page.y + page.height / 2 };
}

/**
 * Where an idea goes, and what it is linked from.
 *
 * Under the card it is added against (the selected one), or beside it with a link when it is
 * to be linked; failing a card, at the next free place near `centre` — and when the caller has
 * no centre of its own, the store's, which is wherever the stage is looking.
 */
export function captureSpot(
  doc: Diagram,
  anchor: DiagramNode | undefined,
  linked: boolean,
  centre?: Point,
): { at?: Point; linkedFrom?: string } {
  if (anchor && linked) return { linkedFrom: anchor.id };
  if (anchor) return { at: below(doc, anchor) };
  if (centre) return { at: clear(doc, centred(centre)) };
  return {};
}

/** Opens the Whiteboard captures go to, making *Ideas* if the Project has none. */
export async function ensureWhiteboard(project: string): Promise<boolean> {
  const board = useWhiteboardStore.getState();
  if (board.path && board.project === project) return true;
  await board.refresh(project);
  const root = useFolioStore.getState().folio?.root;
  const remembered = useDeskStore.getState().whiteboards[whiteboardKey(root, project)];
  const chosen = chooseWhiteboard(useWhiteboardStore.getState().list, remembered);
  if ("open" in chosen) return useWhiteboardStore.getState().open(chosen.open);
  return (await useWhiteboardStore.getState().create(project, chosen.create)) !== null;
}

/** What a capture did, for the line under the field. */
export interface Captured {
  path: string;
  name: string;
  id: string;
}

/** Where the last Tab said the next one is linked from. */
export interface LinkFrom {
  path: string;
  id: string;
}

/** One capture at a time: a quick second line waits for the Whiteboard the first one makes. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Adds `text` as an idea on the Whiteboard. With `fromLater`, it is linked from that card (the
 * one Tab pointed at); otherwise it goes under whatever is selected. Null when there was no
 * Project, no text, or no Whiteboard could be opened.
 */
export function captureIdea(
  project: string,
  text: string,
  fromLater: LinkFrom | null | Promise<LinkFrom | null>,
): Promise<Captured | null> {
  const run = queue.then(async () => {
    // A Tab pointed at an idea that may not have been made yet: by the time this runs it has,
    // because it was ahead of this in the same queue.
    const from = await fromLater;
    const line = text.trim();
    if (!line || !(await ensureWhiteboard(project))) return null;
    const board = useWhiteboardStore.getState();
    if (!board.path || !board.project) return null;
    const linkedFrom =
      from && from.path === board.path && board.doc.nodes.some((n) => n.id === from.id)
        ? from.id
        : undefined;
    const anchor = linkedFrom
      ? board.doc.nodes.find((n) => n.id === linkedFrom)
      : anchorOf(board.doc, board.project, board.path, useDeskStore.getState().selection);
    const root = useFolioStore.getState().folio?.root;
    // With the stage on screen the store already knows where it is looking.
    const centre = stageShown()
      ? undefined
      : viewCentre(board.doc, useCamerasStore.getState().views[cameraKey(root, board.path)]);
    const spot = captureSpot(board.doc, anchor, linkedFrom !== undefined, centre);
    const id = board.addIdea(line, spot.at, spot.linkedFrom);
    return id ? { path: board.path, name: board.name, id } : null;
  });
  queue = run.catch(() => undefined);
  return run;
}
