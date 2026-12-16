import { create } from "zustand";
import { commandRegistry } from "@/features/commands/registry";
import { activeDir } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { type ProjectScreen, useProjectStore } from "@/features/project/store";
import { useTabsStore } from "@/features/tabs/store";
import { useViewsStore } from "@/features/views/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { commands } from "@/ipc";

/**
 * Screens as places (WP-5.11).
 *
 * The Corkboard, Threads, Appearances and a View all take the page, and until now none of them
 * was anywhere as far as navigation was concerned: open a card and Back went to whatever note
 * had been open before the screen, not to the screen. So every look at a card cost a trip back
 * through the Project's tabs, and a planning surface you cannot return to is one you stop
 * leaving.
 *
 * The history of notes is the tabs store's and stays there. This keeps one more fact beside
 * it — *the note you are on was opened from that screen* — which is all Back needs to put the
 * screen back, and Forward to take you to the note again.
 */

export type Place =
  | { kind: "project"; project: string; screen: Exclude<ProjectScreen, null> }
  | { kind: "view"; id: string }
  | { kind: "whiteboard"; path: string };

interface Step {
  /** The note that was opened from the screen. */
  note: string;
  place: Place;
}

interface TrailState {
  /** Set while the active note is one that was opened from a screen. */
  origin: Step | null;
  /** Set after Back has returned to a screen, so Forward can go to the note again. */
  ahead: Step | null;
}

export const useTrailStore = create<TrailState>(() => ({ origin: null, ahead: null }));

/** The screen that has the page, if one does. A View is in front of a Project screen. */
export function placeShown(): Place | null {
  // A Whiteboard (WP-7.7) is in front of everything else that takes the page.
  const whiteboard = useWhiteboardStore.getState().path;
  if (whiteboard) return { kind: "whiteboard", path: whiteboard };
  const view = useViewsStore.getState().view;
  if (view) return { kind: "view", id: view.id };
  const project = useProjectStore.getState();
  if (project.current && project.project && project.screen) {
    return { kind: "project", project: project.current, screen: project.screen };
  }
  return null;
}

function samePlace(a: Place | null, b: Place | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "view" && b.kind === "view") return a.id === b.id;
  if (a.kind === "whiteboard" && b.kind === "whiteboard") return a.path === b.path;
  if (a.kind === "project" && b.kind === "project") {
    return a.project === b.project && a.screen === b.screen;
  }
  return false;
}

/**
 * Where a new note goes. With a Project screen in front it is that Project's folder — you are
 * looking at the Project, not at whatever note happens to be open behind it; otherwise it is
 * the folder of the open note, as it always was.
 */
export function newNoteDir(): string {
  const place = placeShown();
  if (place?.kind === "project") return place.project;
  return activeDir();
}

/** Closes whichever screen has the page. */
export function closeScreens(): void {
  // The Whiteboard is in front: closing it shows whatever it was opened over.
  if (useWhiteboardStore.getState().path) {
    void useWhiteboardStore.getState().close();
    return;
  }
  if (useViewsStore.getState().view) useViewsStore.getState().close();
  if (useProjectStore.getState().screen) useProjectStore.getState().show(null);
}

/**
 * Scrolls to the card or row for `path` on the screen now showing and rings it for a moment:
 * coming back to forty cards is only useful if you can see which one you were on.
 */
export function arriveAt(path: string): void {
  let tries = 0;
  const find = () => {
    const el = document.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
    if (!el) {
      // The screen may still be mounting, or fetching what it shows.
      if (++tries < 20) setTimeout(find, 50);
      return;
    }
    el.scrollIntoView({ block: "center", inline: "center" });
    el.classList.add("aml-arrived");
    setTimeout(() => el.classList.remove("aml-arrived"), 1600);
  };
  requestAnimationFrame(find);
}

async function show(place: Place): Promise<void> {
  if (place.kind === "whiteboard") {
    await useWhiteboardStore.getState().open(place.path);
    return;
  }
  if (place.kind === "view") {
    await useViewsStore.getState().open(place.id);
    return;
  }
  const project = useProjectStore.getState();
  if (project.current === place.project && project.project) project.show(place.screen);
  else await project.enter(place.project, place.screen);
}

/** Shows `path` on one of its Project's screens — the way from a note to its card. */
export async function showOn(
  project: string,
  screen: Exclude<ProjectScreen, null>,
  path: string,
): Promise<void> {
  useViewsStore.getState().close();
  await show({ kind: "project", project, screen });
  arriveAt(path);
}

/**
 * Opens one of the Project's screens from wherever you are — the Project you are in, or
 * failing that the one the open note belongs to — and lands on that note's card. This is
 * what the screens' shortcuts run: from a chapter, one key shows where it sits in the book.
 */
export async function goToScreen(screen: Exclude<ProjectScreen, null>): Promise<void> {
  const active = useTabsStore.getState().current().active;
  let project = useProjectStore.getState().current;
  if (!project && active) {
    const owner = await commands.projectOfNote(active);
    if (owner.status === "ok") project = owner.data;
  }
  if (!project) return;
  useViewsStore.getState().close();
  await show({ kind: "project", project, screen });
  // A story bible is asked for, never assumed: with none, this is where one is offered.
  if (screen === "appearances" && !useProjectStore.getState().project?.bible) {
    useProjectStore.getState().show("dashboard");
    return;
  }
  if (active) arriveAt(active);
}

let unregisterProjects: (() => void) | null = null;

/** "Open Project: The Salt Road" for each Project, rebuilt whenever the list changes. */
function syncProjectCommands(): void {
  unregisterProjects?.();
  unregisterProjects = null;
  const list = useProjectStore.getState().list;
  if (list.length === 0) return;
  unregisterProjects = commandRegistry.register(
    ...list.map((p) => ({
      id: `project.open.${p.path}`,
      title: `Open Project: ${p.name}`,
      group: "Project",
      run: () => {
        useViewsStore.getState().close();
        void useProjectStore.getState().enter(p.path);
        useLayoutStore.getState().openPanel("left");
      },
    })),
  );
}

/** Back: to the screen this note was opened from if there is one, else through the notes. */
export function goBack(): void {
  const { origin } = useTrailStore.getState();
  const active = useTabsStore.getState().current().active;
  if (origin && origin.note === active && !placeShown()) {
    useTrailStore.setState({ origin: null, ahead: origin });
    void show(origin.place).then(() => arriveAt(origin.note));
    return;
  }
  useTabsStore.getState().goBack();
}

/** Forward: from a screen Back returned to, to the note again; else through the notes. */
export function goForward(): void {
  const { ahead } = useTrailStore.getState();
  const active = useTabsStore.getState().current().active;
  if (ahead && ahead.note === active && samePlace(placeShown(), ahead.place)) {
    useTrailStore.setState({ origin: ahead, ahead: null });
    closeScreens();
    return;
  }
  useTabsStore.getState().goForward();
}

/** True when Escape belongs to something else: a field, a menu, a dialog, a floating panel. */
function escapeIsTaken(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return true;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return true;
  }
  if (document.querySelector('[role="dialog"], [role="menu"], [aria-modal="true"]')) return true;
  const { left, right } = useLayoutStore.getState();
  return (left.open && !left.pinned) || (right.open && !right.pinned);
}

/**
 * Starts watching: which screen a note was opened from, and Escape. Mounted once, in `App`.
 * Returns the function that stops it.
 */
export function watchScreens(): () => void {
  // `current()` reads the live store, so it would answer the same for both snapshots.
  const activeIn = (s: {
    folioRoot: string | null;
    byFolio: Record<string, { active: string | null }>;
  }) => (s.folioRoot ? s.byFolio[s.folioRoot]?.active : null) ?? null;
  const offTabs = useTabsStore.subscribe((state, prev) => {
    const active = activeIn(state);
    const before = activeIn(prev);
    if (active === before) return;
    // Read before anything reacts to the change: the screen closes itself a render later.
    const place = placeShown();
    useTrailStore.setState({
      origin: active && place ? { note: active, place } : null,
      ahead: null,
    });
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || !placeShown()) return;
    if (escapeIsTaken(e.target)) return;
    closeScreens();
  };
  window.addEventListener("keydown", onKey);

  syncProjectCommands();
  const offProjects = useProjectStore.subscribe((state, prev) => {
    if (state.list !== prev.list) syncProjectCommands();
  });

  return () => {
    offTabs();
    offProjects();
    unregisterProjects?.();
    unregisterProjects = null;
    window.removeEventListener("keydown", onKey);
  };
}
