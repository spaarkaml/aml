/**
 * What keeps a Whiteboard in step with the rest of AML while it is open (WP-7.7): the
 * palette's commands for the Project you are in, the Notes its cards stand for, the file
 * changing under it, and renames. Mounted once, in `App`.
 */

import { commandRegistry } from "@/features/commands/registry";
import { beforeLeavingFolio, renameFollowers, useFolioStore } from "@/features/folio/store";
import { newWhiteboard, showWhiteboard } from "@/features/navigation/screens";
import { projectOf, useProjectStore } from "@/features/project/store";
import { useTypesStore } from "@/features/types/store";
import { commands, events } from "@/ipc";
import { isWithin, remapPath } from "@/lib/paths";
import { factsOf } from "./facts";
import { useWhiteboardStore } from "./store";

let unregister: (() => void) | null = null;

/**
 * *New Whiteboard* and "Open Whiteboard: Act two" for the Project you are in. They have no
 * shortcuts: a Whiteboard is somewhere you go on purpose — the Desk at its lens, from anywhere.
 */
function syncCommands(): void {
  unregister?.();
  unregister = null;
  const project = useProjectStore.getState().current;
  if (!project) return;
  const { list, listOf } = useWhiteboardStore.getState();
  unregister = commandRegistry.register(
    {
      id: "whiteboard.new",
      title: "New Whiteboard",
      group: "Whiteboard",
      run: () => void newWhiteboard(project),
    },
    ...(listOf === project ? list : []).map((w) => ({
      id: `whiteboard.open.${w.path}`,
      title: `Open Whiteboard: ${w.name}`,
      group: "Whiteboard",
      run: () => void showWhiteboard(w.path),
    })),
  );
}

/** What the open Whiteboard's Notes say, from the Project as the Binder has it. */
function syncFacts(): void {
  const board = useWhiteboardStore.getState();
  const { project, current } = useProjectStore.getState();
  // Only the Project you are in is read here. For any other, nothing is known — which is
  // not the same as every Note being missing, and the cards keep what they last said.
  if (!board.project || !project || current !== board.project || project.path !== board.project) {
    if (board.facts) board.setFacts(null);
    return;
  }
  const types = useTypesStore.getState();
  board.setFacts(factsOf(project, useFolioStore.getState().tree, types));
}

/**
 * A rename anywhere in the Folio. Three things can follow from one:
 *
 * - a Note in a Project moved inside it: the cards that stand for it are rewritten in that
 *   Project's Whiteboards (in Rust, atomically), whether or not one is open;
 * - the open Whiteboard's own file, or a folder above it, moved: it is still the open one;
 * - neither: nothing.
 *
 * Asked before the move, so that what is unsaved is on disk before Rust rewrites the file;
 * the answer is run after it.
 */
async function followRename(from: string, to: string): Promise<(() => Promise<void>) | null> {
  const board = useWhiteboardStore.getState();
  const owner = projectOf(useProjectStore.getState().list, from)?.path ?? null;
  const within = owner !== null && isWithin(to, owner) && to !== owner;
  const carried = board.path !== null && isWithin(board.path, from);
  if (!within && !carried) return null;
  if (board.path && (carried || board.project === owner)) await board.save();
  return async () => {
    const open = useWhiteboardStore.getState();
    if (carried && open.path && open.project) {
      open.moved(remapPath(open.project, from, to), remapPath(open.path, from, to));
    }
    if (!within || !owner) return;
    const r = await commands.whiteboardsFollowRename(
      owner,
      from.slice(owner.length + 1),
      to.slice(owner.length + 1),
    );
    // The file under the open Whiteboard was rewritten: take it, as for any change on disk.
    if (r.status === "ok" && r.data > 0) await useWhiteboardStore.getState().changedOnDisk();
  };
}

/** Starts all of it. Returns the function that stops it. */
export function watchWhiteboards(): () => void {
  const refreshList = () => {
    const project = useProjectStore.getState().current;
    if (project) void useWhiteboardStore.getState().refresh(project);
    else useWhiteboardStore.setState({ list: [], listOf: null });
  };

  syncCommands();
  refreshList();
  const offProject = useProjectStore.subscribe((state, prev) => {
    if (state.current !== prev.current) {
      syncCommands();
      refreshList();
      // A Whiteboard belongs to the Project you are in: leaving the Project leaves it.
      const board = useWhiteboardStore.getState();
      if ((board.path || board.naming) && board.project !== state.current) {
        if (board.naming !== state.current) void board.close();
      }
    }
    if (state.project !== prev.project || state.current !== prev.current) syncFacts();
  });
  const offBoard = useWhiteboardStore.subscribe((state, prev) => {
    if (state.list !== prev.list || state.listOf !== prev.listOf) syncCommands();
    if (state.project !== prev.project) syncFacts();
  });
  const offTree = useFolioStore.subscribe((state, prev) => {
    if (state.tree !== prev.tree) syncFacts();
    // Another Folio: nothing of the last one's is open in it, and nothing of it may be
    // written there. (It was saved on the way out, by `leave` below.)
    if (state.folio?.root !== prev.folio?.root) {
      useWhiteboardStore.getState().forget();
      useWhiteboardStore.setState({ list: [], listOf: null });
    }
  });
  const offTypes = useTypesStore.subscribe((state, prev) => {
    if (state.list !== prev.list || state.byNote !== prev.byNote) syncFacts();
  });

  renameFollowers.push(followRename);
  const leave = () => useWhiteboardStore.getState().leave();
  beforeLeavingFolio.push(leave);

  // The watcher reports every change under the Folio, a Whiteboard's `.svg` among them.
  let unlisten: (() => void) | null = null;
  let stopped = false;
  void events.folioChanged
    .listen((e) => {
      const paths = e.payload.paths;
      void useWhiteboardStore.getState().changedOnDisk(paths);
      // One made, renamed or trashed on the other machine changes what the palette offers.
      if (paths.length === 0 || paths.some((p) => p.includes("/whiteboards"))) refreshList();
    })
    .then((off) => {
      if (stopped) off();
      else unlisten = off;
    });

  return () => {
    stopped = true;
    unlisten?.();
    offProject();
    offBoard();
    offTree();
    offTypes();
    const at = renameFollowers.indexOf(followRename);
    if (at !== -1) renameFollowers.splice(at, 1);
    const left = beforeLeavingFolio.indexOf(leave);
    if (left !== -1) beforeLeavingFolio.splice(left, 1);
    unregister?.();
    unregister = null;
  };
}
