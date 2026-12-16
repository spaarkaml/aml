import type { ComponentType } from "react";
import { AppearancesScreen } from "@/features/project/AppearancesScreen";
import { ColourBy } from "@/features/project/ColourBy";
import { Corkboard } from "@/features/project/Corkboard";
import { Outliner, OutlinerControls } from "@/features/project/Outliner";
import { ThreadsScreen } from "@/features/project/ThreadsScreen";
import type { Project } from "@/ipc";
import type { Direction } from "./moves";
import { shiftInOutliner, shiftInThreads, shiftOnCorkboard } from "./shift";
import { WhiteboardControls } from "./WhiteboardControls";
import { WhiteboardLens } from "./WhiteboardLens";

/**
 * A lens: one way of laying a Project out in the Desk's centre (WP-5.12).
 *
 * This list is the only place a lens is named. The control in the top bar, ⌘1…⌘n, which
 * lens a Project falls back to and what the path bar carries are all read from it — so
 * adding one is adding an entry here, in the position it is to have, and nothing else.
 *
 * What a lens has to do to take part in the selection is in `pick.ts`: put `selectable(ref)`
 * on whatever stands for a Note, a Thread or a part. The arrow keys, the Context panel and
 * the status bar follow from that.
 */
export interface Lens {
  /** Kept per device as the lens last shown, and what a place in the history names. */
  id: string;
  label: string;
  /** Whether this Project can show it. Left out, every Project can. */
  available?: (project: Project) => boolean;
  /** The lens itself, laid out in the Desk's centre. It reads the Project from its store. */
  Body: ComponentType;
  /** Its own controls, shown in the path bar beside where you are. */
  Controls?: ComponentType;
  /**
   * What ⌥ and an arrow do here: moves the selected thing rather than the selection. Returns
   * whether anything moved. Left out, ⌥-arrows do nothing in this lens.
   */
  shift?: (direction: Direction) => boolean;
}

export const LENSES: Lens[] = [
  // The Whiteboard is first (WP-5.12 A): it is where capture lands, and what a device that has
  // never chosen a lens sees.
  { id: "whiteboard", label: "Whiteboard", Body: WhiteboardLens, Controls: WhiteboardControls },
  {
    id: "corkboard",
    label: "Corkboard",
    Body: Corkboard,
    Controls: ColourBy,
    shift: shiftOnCorkboard,
  },
  { id: "threads", label: "Threads", Body: ThreadsScreen, shift: shiftInThreads },
  {
    id: "appearances",
    label: "Appearances",
    // Nothing is seeded (WP-5.9): the lens exists once a story bible has been asked for.
    available: (project) => project.bible !== null,
    Body: AppearancesScreen,
  },
  {
    id: "outliner",
    label: "Outliner",
    Body: Outliner,
    Controls: OutlinerControls,
    shift: shiftInOutliner,
  },
];

/** The lenses this Project can show, in the order ⌘1…⌘n counts them. */
export function lensesFor(project: Project | null): Lens[] {
  if (!project) return [];
  return LENSES.filter((lens) => lens.available?.(project) ?? true);
}

/**
 * The lens to show: the one last shown if this Project has it, else its first. (A device
 * that was last on Appearances, in a Project with no story bible, sees the Corkboard.)
 */
export function lensFor(project: Project | null, stored: string): Lens | null {
  const lenses = lensesFor(project);
  return lenses.find((lens) => lens.id === stored) ?? lenses[0] ?? null;
}
