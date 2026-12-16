import { confirm, open as openDialog } from "@tauri-apps/plugin-dialog";
import { create } from "zustand";
import { useBoundingsStore } from "@/features/boundings/store";
import { useEditorStore } from "@/features/editor/store";
import { useLayoutStore } from "@/features/layout/store";
import { askRenameDecision, type RenameDecision, useLinkStore } from "@/features/links/store";
import { useTabsStore } from "@/features/tabs/store";
import { useWritingStore } from "@/features/writing/store";
import { commands, type FolioInfo, type RecentFolio, type TreeNode } from "@/ipc";
import { baseName, isWithin, joinPath, noteTitle, parentDir } from "@/lib/paths";
import { useBrowserStore } from "./browserStore";
import { describeFolioError } from "./errors";

export { describeFolioError } from "./errors";

interface FolioState {
  folio: FolioInfo | null;
  tree: TreeNode[];
  recent: RecentFolio[];
  busy: boolean;
  error: string | null;
  /** Non-Folio folder the user picked; offered for creation. */
  pendingCreate: string | null;
  /** True once `bootstrap` has finished, so the shell does not flash Welcome on the way in. */
  booted: boolean;
  bootstrap: () => Promise<void>;
  openPath: (path: string) => Promise<boolean>;
  createAt: (path: string, name?: string) => Promise<boolean>;
  pickAndOpen: () => Promise<void>;
  pickAndCreate: () => Promise<void>;
  refreshTree: () => Promise<void>;
  close: () => Promise<void>;
  clearError: () => void;
  /**
   * Creates a note in `dir` and opens it. Without `name` it is `Untitled.md` (next free
   * name) and an inline rename starts; with `name` the note is `<name>.md` (next free).
   * `open: false` only makes it — for a surface that names things in place and is not left.
   */
  createNote: (dir: string, name?: string, options?: { open?: boolean }) => Promise<string | null>;
  /** Creates a folder in `dir`: `<name>` (next free), or `New folder` with an inline rename. */
  createFolder: (dir: string, name?: string) => Promise<string | null>;
  /**
   * Renames or moves an entry; `to` is the full new relative path. Links pointing at the
   * moved note(s) are previewed and, with the user's consent (`links: "ask"`, the default),
   * rewritten after the move.
   */
  rename: (from: string, to: string, links?: RenameDecision | "ask") => Promise<boolean>;
  /** Reverses the last rename, rewriting links back without asking. */
  undoRename: () => Promise<boolean>;
  /** Moves an entry to the OS trash after confirmation. */
  trash: (path: string) => Promise<boolean>;
}

/** Depth-first search of the loaded tree. */
export function findNode(tree: TreeNode[], path: string): TreeNode | undefined {
  for (const n of tree) {
    if (n.path === path) return n;
    if (n.kind === "folder") {
      const hit = findNode(n.children, path);
      if (hit) return hit;
    }
  }
  return undefined;
}

function childNames(tree: TreeNode[], dir: string): Set<string> {
  const nodes = dir ? (findNode(tree, dir)?.children ?? []) : tree;
  return new Set(nodes.map((n) => n.name.toLowerCase()));
}

/** "Untitled", "Untitled 2", … — first name not already used in `dir`. */
export function freeName(tree: TreeNode[], dir: string, base: string, ext = ""): string {
  const taken = childNames(tree, dir);
  for (let i = 1; ; i++) {
    const name = `${i === 1 ? base : `${base} ${i}`}${ext}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/**
 * Whether an inline rename asked of the Browser has anywhere to appear. The field lives in
 * the panel's first view — the Folio tree, or the Binder inside a Project — so with the
 * panel closed, on another view, or hidden by Zen, nothing would show it and nothing would
 * ever take it away again. A rename nobody could see is what kept an `Untitled` note from
 * naming itself after its heading (WP-3.12): the auto-title waits for a rename to finish.
 */
function browserShowsRename(): boolean {
  const { left, leftView } = useLayoutStore.getState();
  return left.open && leftView === "folio" && !useWritingStore.getState().zen;
}

/**
 * Others who keep paths that a rename has to carry along: a Project's manifest names its
 * documents by path, as a Bounding does. Each is asked before the entry moves, while what it
 * needs to know can still be read, and what it hands back is run once the entry has moved.
 * They register themselves, so this store does not have to know who they are.
 */
export type RenameFollower = (from: string, to: string) => Promise<(() => Promise<void>) | null>;
export const renameFollowers: RenameFollower[] = [];

/**
 * Things that save themselves and so must be written out before the Folio they belong to is
 * closed or another one is opened (a Whiteboard's last change is under a second old when it
 * happens). They register themselves, as rename followers do.
 */
export const beforeLeavingFolio: Array<() => Promise<unknown>> = [];

/**
 * Writes out everything still waiting for its pause: the open note and whatever registered
 * above. Called before the Folio is closed or changed, before an update restarts the app, and
 * before the window closes (`app/quit.ts`) — a save is at most a second behind the typing,
 * and that second is the last sentence somebody wrote.
 */
export async function leaveFolio(): Promise<void> {
  await Promise.allSettled([
    useEditorStore.getState().flush(),
    ...beforeLeavingFolio.map((leave) => leave()),
  ]);
}

export const useFolioStore = create<FolioState>((set, get) => ({
  folio: null,
  tree: [],
  recent: [],
  booted: false,
  busy: false,
  error: null,
  pendingCreate: null,

  bootstrap: async () => {
    const [current, recent] = await Promise.all([commands.folioCurrent(), commands.folioRecent()]);
    set({ recent });
    if (current.status === "ok" && current.data) {
      set({ folio: current.data, booted: true });
      await get().refreshTree();
      return;
    }
    // Launch back into the Folio you were last in. The Welcome screen is for a first run —
    // after that it is a door you have already walked through, and `folio.open` in the
    // palette is the way back out to another one. A Folio that has moved or been deleted
    // falls through to Welcome with the reason on screen rather than failing silently.
    const last = recent[0];
    if (last) await get().openPath(last.path);
    set({ booted: true });
  },

  openPath: async (path) => {
    await leaveFolio();
    set({ busy: true, error: null, pendingCreate: null });
    const r = await commands.folioOpen(path);
    if (r.status === "error") {
      set({
        busy: false,
        error: describeFolioError(r.error),
        pendingCreate: r.error.kind === "notAFolio" ? path : null,
      });
      return false;
    }
    set({ folio: r.data, busy: false, recent: await commands.folioRecent() });
    await get().refreshTree();
    return true;
  },

  createAt: async (path, name) => {
    await leaveFolio();
    set({ busy: true, error: null, pendingCreate: null });
    const r = await commands.folioCreate(path, name ?? null);
    if (r.status === "error") {
      set({ busy: false, error: describeFolioError(r.error) });
      return false;
    }
    set({ folio: r.data, busy: false, recent: await commands.folioRecent() });
    await get().refreshTree();
    return true;
  },

  pickAndOpen: async () => {
    const picked = await openDialog({ directory: true, multiple: false, title: "Open Folio" });
    if (typeof picked === "string") await get().openPath(picked);
  },

  pickAndCreate: async () => {
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "Choose a folder for the new Folio",
    });
    if (typeof picked === "string") await get().createAt(picked);
  },

  refreshTree: async () => {
    const r = await commands.folioTree();
    if (r.status === "ok") set({ tree: r.data });
    else set({ error: describeFolioError(r.error) });
  },

  close: async () => {
    await leaveFolio();
    await commands.folioClose();
    set({ folio: null, tree: [] });
  },

  clearError: () => set({ error: null }),

  createNote: async (dir, name, options) => {
    const path = joinPath(dir, freeName(get().tree, dir, name ?? "Untitled", ".md"));
    const r = await commands.entryCreateNote(path);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return null;
    }
    await get().refreshTree();
    const browser = useBrowserStore.getState();
    browser.reveal(path);
    if (options?.open === false) return path;
    useTabsStore.getState().open(path);
    if (!name && browserShowsRename()) browser.startRename(path);
    return path;
  },

  createFolder: async (dir, name) => {
    const path = joinPath(dir, freeName(get().tree, dir, name ?? "New folder"));
    const r = await commands.entryCreateFolder(path);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return null;
    }
    await get().refreshTree();
    const browser = useBrowserStore.getState();
    browser.reveal(path);
    if (!name && browserShowsRename()) browser.startRename(path);
    return path;
  },

  rename: async (from, to, links = "ask") => {
    if (from === to) return true;
    const editor = useEditorStore.getState();
    if (editor.path && isWithin(editor.path, from) && editor.dirty) await editor.saveNow();
    let decision: RenameDecision = links === "ask" ? "skip" : links;
    let preview = null;
    if (links !== "skip") {
      const p = await commands.linkRenamePreview(from, to);
      if (p.status === "ok" && p.data.links > 0) {
        preview = p.data;
        if (links === "ask") decision = await askRenameDecision(p.data);
        if (decision === "cancel") return false;
      }
    }
    const followers = await Promise.all(renameFollowers.map((follow) => follow(from, to)));
    const r = await commands.entryRename(from, to);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return false;
    }
    useEditorStore.getState().renamed(from, to);
    useTabsStore.getState().rename(from, to);
    useBrowserStore.getState().rename(from, to);
    for (const followed of followers) await followed?.();
    if (preview && decision === "update") {
      // The open note may be one of those rewritten; flush it first so nothing is lost.
      const ed = useEditorStore.getState();
      if (ed.dirty) await ed.saveNow();
      const applied = await commands.linkRenameApply(preview.notes);
      if (applied.status === "error") set({ error: describeFolioError(applied.error) });
    }
    useLinkStore.getState().set({ lastRename: { from, to } });
    useLinkStore.getState().invalidate();
    // Boundings hold paths; Rust has already followed the move, so re-read them.
    void useBoundingsStore.getState().refresh();
    await get().refreshTree();
    return true;
  },

  undoRename: async () => {
    const last = useLinkStore.getState().lastRename;
    if (!last) return false;
    const ok = await get().rename(last.to, last.from, "update");
    if (ok) useLinkStore.getState().set({ lastRename: null });
    return ok;
  },

  trash: async (path) => {
    const node = findNode(get().tree, path);
    const what =
      node?.kind === "folder"
        ? `the folder "${baseName(path)}" and everything in it`
        : `"${noteTitle(path)}"`;
    const ok = await confirm(`Move ${what} to the ${trashName()}?`, {
      title: "Move to Trash",
      kind: "warning",
      okLabel: "Move to Trash",
      cancelLabel: "Cancel",
    });
    if (!ok) return false;
    const editor = useEditorStore.getState();
    if (editor.path && isWithin(editor.path, path)) await editor.close();
    const r = await commands.entryTrash(path);
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return false;
    }
    useTabsStore.getState().closeWithin(path);
    useBrowserStore.getState().forget(path);
    await get().refreshTree();
    return true;
  },
}));

function trashName(): string {
  return navigator.platform.toLowerCase().includes("win") ? "Recycle Bin" : "Trash";
}

/** Folder that "New Note" should target: the active note's folder, else the root. */
export function activeDir(): string {
  const p = useEditorStore.getState().path;
  return p ? parentDir(p) : "";
}
