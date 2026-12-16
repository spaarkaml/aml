import { create } from "zustand";
import { commandRegistry } from "@/features/commands/registry";
import { noteRef, notesIn, onlyNote } from "@/features/desk/selection";
import { deskShown } from "@/features/desk/shown";
import { useDeskStore, whiteboardKey } from "@/features/desk/store";
import { activeDir, useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { useProjectStore } from "@/features/project/store";
import { useTabsStore } from "@/features/tabs/store";
import { useViewsStore } from "@/features/views/store";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { useWritingStore } from "@/features/writing/store";
import { commands } from "@/ipc";
import { parentDir } from "@/lib/paths";

/**
 * Screens as places (WP-5.11), and the Desk as one of them (WP-5.12).
 *
 * A place is somewhere that is not a note: the Desk at a lens, or a View. Open a note from
 * one and Back returns to it rather than to whatever note was open before — a planning
 * surface you cannot return to is one you stop leaving.
 *
 * The history of notes is the tabs store's and stays there. This keeps one more fact beside
 * it — *the note you are on was opened from that place* — which is all Back needs to put the
 * place back, and Forward to take you to the note again.
 *
 * The Desk is a Layout, not something laid over the Page: going to a note is what brings the
 * Page forward, and that happens here, in one place, for every way a note can be gone to.
 */

export type Place =
  // A Whiteboard is the Desk at its lens (WP-5.12 A); `whiteboard` is which file it was showing.
  | { kind: "desk"; project: string; lens: string; whiteboard?: string }
  | { kind: "view"; id: string };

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

const onDesk = () => useLayoutStore.getState().layout === "desk";

/** The place that has the centre, if one does. A View is in front of the Desk. */
export function placeShown(): Place | null {
  const view = useViewsStore.getState().view;
  if (view) return { kind: "view", id: view.id };
  const project = useProjectStore.getState();
  if (onDesk() && project.current && project.project) {
    const lens = useDeskStore.getState().lens;
    const board = useWhiteboardStore.getState();
    // The Whiteboard's own lens is that file: going back to it is going back to the file.
    const whiteboard =
      lens === "whiteboard" && board.path && board.project === project.current
        ? board.path
        : undefined;
    return {
      kind: "desk",
      project: project.current,
      lens,
      ...(whiteboard ? { whiteboard } : {}),
    };
  }
  return null;
}

/** The same place — for the Desk, the same Project's, whichever lens it has moved to since. */
function samePlace(a: Place | null, b: Place | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "view" && b.kind === "view") return a.id === b.id;
  if (a.kind === "desk" && b.kind === "desk") return a.project === b.project;
  return false;
}

/**
 * Where a new note goes. On the Desk it is the Project's folder — you are looking at the
 * Project, not at whatever note happens to be open behind it; otherwise it is the folder of
 * the open note, as it always was.
 */
export function newNoteDir(): string {
  const place = placeShown();
  if (place?.kind === "desk") return place.project;
  return activeDir();
}

/** Leaves whichever places have the centre — there can be one over another — for the Page. */
export function closeScreens(): void {
  // A Whiteboard is not closed by going to a note — it is the Desk's, and is as you left it
  // when you come back — but what is unsaved is written now, not in a moment.
  void useWhiteboardStore.getState().save();
  if (useViewsStore.getState().view) useViewsStore.getState().close();
  useLayoutStore.getState().setLayout("page");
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
  if (place.kind === "view") {
    await useViewsStore.getState().open(place.id);
    return;
  }
  const project = useProjectStore.getState();
  if (project.current !== place.project || !project.project) {
    await project.enter(place.project, "stay");
    if (useProjectStore.getState().current !== place.project) return;
  }
  // Which lens a Project can show is the Desk's to say: one it cannot is shown as its first.
  useDeskStore.getState().setLens(place.lens);
  useViewsStore.getState().close();
  useLayoutStore.getState().setLayout("desk");
  if (place.whiteboard) {
    const root = useFolioStore.getState().folio?.root;
    useDeskStore.getState().setWhiteboard(whiteboardKey(root, place.project), place.whiteboard);
    await useWhiteboardStore.getState().open(place.whiteboard);
  }
}

/**
 * Shows the Whiteboard at `path` on the Desk, from wherever you are (*Open Whiteboard: …*).
 * It is the Desk at that lens, showing that file; which file is remembered per device.
 */
export async function showWhiteboard(path: string): Promise<void> {
  const project = parentDir(parentDir(path));
  await show({ kind: "desk", project, lens: "whiteboard", whiteboard: path });
}

/** *New Whiteboard*, from wherever you are: the Desk at the Whiteboard lens, asking for a name. */
export async function newWhiteboard(project: string): Promise<void> {
  await show({ kind: "desk", project, lens: "whiteboard" });
  await useWhiteboardStore.getState().begin(project);
}

/** Selects `path` on the Desk and brings its card into view. */
function land(path: string): void {
  useDeskStore.getState().select(noteRef(path));
  arriveAt(path);
}

/** Shows `path` on the Desk at one of its Project's lenses — the way from a note to its card. */
export async function showOn(project: string, lens: string, path: string): Promise<void> {
  await show({ kind: "desk", project, lens });
  land(path);
}

/**
 * Shows the Project itself: the Desk with nothing selected, which is when the Context panel
 * is the Project's — its goal, where its words are, its threads. (This is where the Project
 * dashboard went: the top bar's Project name and the Binder's title both come here.)
 */
export async function showProject(): Promise<void> {
  const project = useProjectStore.getState().current;
  if (!project) return;
  await show({ kind: "desk", project, lens: useDeskStore.getState().lens });
  useDeskStore.getState().clear();
  useLayoutStore.getState().openPanel("right");
}

/**
 * The Project the Desk is to show from wherever you are: the one you are in, or failing that
 * the one the open note belongs to.
 */
async function projectHere(): Promise<string | null> {
  const active = useTabsStore.getState().current().active;
  const project = useProjectStore.getState().current;
  if (project || !active) return project;
  const owner = await commands.projectOfNote(active);
  return owner.status === "ok" ? owner.data : null;
}

/**
 * Shows the Desk at a lens from wherever you are, on the open note's card. This is what the
 * lenses' shortcuts run: from a chapter, one key shows where it sits in the book. Already on
 * the Desk it only changes the lens, and what is selected stays selected.
 */
export async function goToScreen(lens: string): Promise<void> {
  const from = placeShown();
  const active = useTabsStore.getState().current().active;
  const project = await projectHere();
  if (!project) {
    // No Project to show: the Desk says so, and offers the ones there are.
    useDeskStore.getState().setLens(lens);
    useViewsStore.getState().close();
    useLayoutStore.getState().setLayout("desk");
    return;
  }
  await show({ kind: "desk", project, lens });
  // A story bible is asked for, never assumed: with none, the Project itself is shown, and
  // that is where one is offered.
  if (lens === "appearances" && !useProjectStore.getState().project?.bible) {
    useDeskStore.getState().clear();
    return;
  }
  if (from?.kind !== "desk" && active?.startsWith(`${project}/`)) land(active);
}

/**
 * Desk ⇄ Page (⇧⌘L, and the control in the top bar).
 *
 * To the Desk: the lens it was left at, with the note you were writing selected and in view.
 * To the Page: with one Note selected, that Note, opened; otherwise the tab you last had.
 */
export async function toggleDesk(): Promise<void> {
  if (onDesk()) {
    const note = onlyNote(useDeskStore.getState().selection);
    // Opening is what brings the Page forward (see `watchScreens`), and Back returns here.
    if (note && deskShown()) useTabsStore.getState().open(note);
    else closeScreens();
    return;
  }
  await goToScreen(useDeskStore.getState().lens);
}

/** Opens what is selected on the Desk on the Page (⌘↩): the Note, or the newest of several. */
export function openSelected(): void {
  const note = notesIn(useDeskStore.getState().selection).at(-1);
  if (note) useTabsStore.getState().open(note);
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
        void useProjectStore
          .getState()
          .enter(p.path)
          .then(() => useLayoutStore.getState().openPanel("left"));
      },
    })),
  );
}

/** Back: to the place this note was opened from if there is one, else through the notes. */
export function goBack(): void {
  const { origin } = useTrailStore.getState();
  const active = useTabsStore.getState().current().active;
  if (origin && origin.note === active && !placeShown()) {
    useTrailStore.setState({ origin: null, ahead: origin });
    // The Desk comes back at that lens with that card selected; a View with its row in view.
    void show(origin.place).then(() =>
      origin.place.kind === "desk" ? land(origin.note) : arriveAt(origin.note),
    );
    return;
  }
  useTabsStore.getState().goBack();
}

/** Forward: from a place Back returned to, to the note again; else through the notes. */
export function goForward(): void {
  const { ahead } = useTrailStore.getState();
  const active = useTabsStore.getState().current().active;
  if (ahead && ahead.note === active && samePlace(placeShown(), ahead.place)) {
    // Going to the note is what leaves the place, and what makes it the note's origin again.
    useTabsStore.getState().open(ahead.note);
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

/** Takes the keyboard out of the Note's text in the Desk's Context panel; false if it is not there. */
function leaveText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement) || !onDesk()) return false;
  if (!target.isContentEditable || !target.closest('[data-place="compact"]')) return false;
  // A menu the text opened — the slash menu, a link, a right-click — has the first Escape.
  if (
    document.querySelector(
      '[role="menu"], [role="dialog"], [data-testid="slash-menu"], [data-testid="link-menu"]',
    )
  )
    return false;
  target.blur();
  return true;
}

/**
 * Starts watching: which place a note was opened from, and Escape. Mounted once, in `App`.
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
    if (state.visits === prev.visits) {
      // The active note moved without anyone going anywhere — a rename, a closed tab — so
      // whatever it was opened from is no longer a fact about it.
      if (active !== activeIn(prev)) useTrailStore.setState({ origin: null, ahead: null });
      return;
    }
    // A note was gone to (or the Overview was). Read where from before anything reacts.
    const place = placeShown();
    useTrailStore.setState({
      origin: active && place ? { note: active, place } : null,
      ahead: null,
    });
    // Notes are read and written on the Page: going to one is what brings it forward.
    closeScreens();
  });

  // Escape closes a View, and shows what it was opened over. On the Desk it works down what
  // there is — the text, then Peek, then the selection — and does nothing more: the Desk is half
  // of the app, not something in front of the Page to be dismissed. (A Whiteboard is the Desk's
  // own, and has its Escape in its stage.)
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (escapeIsTaken(e.target)) return;
    if (useViewsStore.getState().view) useViewsStore.getState().close();
    else if (onDesk()) {
      const desk = useDeskStore.getState();
      if (desk.peek) desk.setPeek(false);
      else desk.clear();
    }
  };
  window.addEventListener("keydown", onKey);
  // The text in the Context panel is a field, and so Escape is its own — except that a field
  // is no place to be stuck: the first one leaves the text, and the next is the Desk's. The
  // editor takes every Escape for itself before it reaches here (it is prevented by the time
  // the bubble phase has it), so this listens first — and leaves an open menu to close.
  const onKeyFirst = (e: KeyboardEvent) => {
    // Escape while a character is being composed is the input method's.
    if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
    if (!leaveText(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("keydown", onKeyFirst, true);

  // Zen is the Page with everything else put away, the Desk included: however the Desk was
  // come to, Zen is over.
  const offLayout = useLayoutStore.subscribe((state, prev) => {
    if (state.layout !== prev.layout && state.layout === "desk") {
      useWritingStore.getState().setZen(false);
    }
  });

  syncProjectCommands();
  const offProjects = useProjectStore.subscribe((state, prev) => {
    if (state.list !== prev.list) syncProjectCommands();
  });

  return () => {
    offTabs();
    offLayout();
    offProjects();
    unregisterProjects?.();
    unregisterProjects = null;
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keydown", onKeyFirst, true);
  };
}
