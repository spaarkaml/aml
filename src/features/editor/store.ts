import { create } from "zustand";
import { describeFolioError } from "@/features/folio/errors";
import { commands } from "@/ipc";
import { docToMarkdown, markdownToDoc, type PmDoc, type PmNode } from "@/lib/markdown";
import { remapPath } from "@/lib/paths";
import { countWords } from "@/lib/wordcount";

export const SAVE_DEBOUNCE_MS = 1000;

interface EditorState {
  path: string | null;
  /** Document loaded from disk; the live editor takes it from here. */
  doc: PmDoc | null;
  /** Bumped whenever `doc` is replaced from disk so the editor knows to reload content. */
  docVersion: number;
  mtime: number | null;
  dirty: boolean;
  saving: boolean;
  words: number;
  error: string | null;
  /** A save was refused because the file on disk is not the one we read. */
  conflict: { diskMtime: number | null } | null;
  /**
   * Reads `path` into the editor, saving what was there first. Resolves false only when the
   * note could not be read; an `open` overtaken by a later one resolves true and changes
   * nothing — the last note asked for is the one that arrives.
   */
  open: (path: string) => Promise<boolean>;
  /** Abandons a note still being read: the one already here is the one wanted after all. */
  stay: () => void;
  /** Called by the editor on every transaction with the current document. */
  changed: (doc: PmNode) => void;
  saveNow: () => Promise<boolean>;
  reloadFromDisk: () => Promise<void>;
  overwriteDisk: () => Promise<boolean>;
  /** The open note as markdown right now, including edits not yet saved. */
  /** Saves whatever is unsaved, waiting first for a write already on its way out. */
  flush: () => Promise<void>;
  currentMarkdown: () => string;
  noteChangedOnDisk: (path: string) => void;
  /** The open note (or a folder above it) was renamed by us; keep following the file. */
  renamed: (from: string, to: string) => void;
  close: () => Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let latest: PmNode | null = null;
/**
 * Which `open` is the current one. Reading a note is two awaits — the save of the one before
 * it, then the read — and a selection moving across cards (WP-5.12) asks for the next before
 * the last has arrived. Whichever read finished last used to win, which is not the same as
 * whichever was asked for last.
 */
let opening = 0;
/** The note the current `open` is bringing, until it has arrived. */
let arriving: string | null = null;
/** The write on its way to disk, if there is one. */
let writing: Promise<boolean> | null = null;

function cancelTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  path: null,
  doc: null,
  docVersion: 0,
  mtime: null,
  dirty: false,
  saving: false,
  words: 0,
  error: null,
  conflict: null,

  open: async (path) => {
    const mine = ++opening;
    arriving = path;
    // What was typed into the note being left is on disk before anything replaces it.
    if (get().dirty) await get().saveNow();
    if (mine !== opening) return true;
    cancelTimer();
    const r = await commands.noteRead(path);
    if (mine !== opening) return true;
    arriving = null;
    if (r.status === "error") {
      set({ error: describeFolioError(r.error) });
      return false;
    }
    const doc = markdownToDoc(r.data.text);
    latest = doc;
    set((s) => ({
      path,
      doc,
      docVersion: s.docVersion + 1,
      mtime: r.data.mtime,
      dirty: false,
      words: countWords(doc),
      error: null,
      conflict: null,
    }));
    return true;
  },

  stay: () => {
    // Only a different note is turned away: this one being read again (after a conflict was
    // resolved, or the file changed on disk) is still wanted.
    if (arriving === null || arriving === get().path) return;
    opening += 1;
    arriving = null;
  },

  changed: (doc) => {
    latest = doc;
    // Keep `doc` current (without bumping docVersion) so a remounted editor resumes from
    // the latest text rather than the on-disk copy.
    set({ doc: doc as PmDoc, dirty: true, words: countWords(doc) });
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      void get().saveNow();
    }, SAVE_DEBOUNCE_MS);
  },

  saveNow: async () => {
    // One write at a time. A second begun while the first is in flight would carry the same
    // expected mtime, and be refused as a conflict with a change AML made itself.
    while (writing) await writing;
    const { path, mtime, dirty, conflict } = get();
    if (!path || !latest || !dirty || conflict) return false;
    cancelTimer();
    set({ saving: true });
    const text = docToMarkdown(latest);
    const write = (async () => {
      const r = await commands.noteWrite(path, text, mtime);
      if (r.status === "error") {
        if (r.error.kind === "conflict") {
          set({ saving: false, conflict: { diskMtime: r.error.detail.disk_mtime } });
        } else {
          set({ saving: false, error: describeFolioError(r.error) });
        }
        return false;
      }
      // Only clear dirty if nothing changed while the write was in flight.
      set((s) => ({
        saving: false,
        mtime: r.data.mtime,
        dirty: s.dirty && latest !== latestAtSave,
      }));
      return true;
    })();
    writing = write;
    try {
      return await write;
    } finally {
      if (writing === write) writing = null;
    }
  },

  reloadFromDisk: async () => {
    const path = get().path;
    if (!path) return;
    set({ dirty: false, conflict: null });
    await get().open(path);
  },

  overwriteDisk: async () => {
    const { path } = get();
    if (!path || !latest) return false;
    set({ conflict: null, mtime: null, dirty: true });
    return get().saveNow();
  },

  flush: async () => {
    // A second write sent while the first is out would name the mtime the first is about to
    // replace, and be refused as a conflict with ourselves.
    while (get().saving) await new Promise((r) => setTimeout(r, 20));
    if (get().dirty && !get().conflict) await get().saveNow();
  },

  currentMarkdown: () => {
    const doc = latest ?? get().doc;
    return doc ? docToMarkdown(doc) : "";
  },

  noteChangedOnDisk: (path) => {
    if (path !== get().path) return;
    // A dirty note is deliberately left alone. Our own atomic write trips the watcher exactly
    // as a foreign edit does, and the watcher's 300 ms debounce means that event always lands
    // *after* the write finished — so anything raised here fires on every pause in typing and
    // is almost never real. The guard that matters is `expected_mtime` on the next save: if
    // the file really did move, the write is refused and `conflict` is set from a comparison
    // against the file itself rather than guessed from an event.
    if (get().saving || get().dirty) return;
    void commands.noteRead(path).then((r) => {
      if (get().path !== path || get().dirty) return;
      if (r.status === "ok" && r.data.mtime === get().mtime) return;
      void get().reloadFromDisk();
    });
  },

  renamed: (from, to) => {
    const path = get().path;
    if (!path) return;
    const next = remapPath(path, from, to);
    if (next !== path) set({ path: next });
  },

  close: async () => {
    // Closing is the last word too: a note still being read must not arrive after it.
    const mine = ++opening;
    arriving = null;
    if (get().dirty && !get().conflict) await get().saveNow();
    if (mine !== opening) return;
    cancelTimer();
    latest = null;
    set({
      path: null,
      doc: null,
      mtime: null,
      dirty: false,
      words: 0,
      conflict: null,
    });
  },
}));

// Snapshot of the document at the moment a save started; compared after the write returns.
let latestAtSave: PmNode | null = null;
useEditorStore.subscribe((s, prev) => {
  if (s.saving && !prev.saving) latestAtSave = latest;
});
