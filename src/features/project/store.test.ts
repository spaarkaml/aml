import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { vi } from "vitest";
import type { BinderItem, Project } from "@/ipc";

/**
 * The Desk's big risk (WP-5.12). On the Desk the selected Note is the one loaded in the
 * editor, so a card edited there is, as a rule, the card of the open note. Written from
 * Rust — as every card write used to be — the file changes under the editor, and the
 * editor's next save is refused as a conflict with a change AML made itself.
 */

const ok = <T>(data: T) => Promise.resolve({ status: "ok" as const, data });
const ipc = {
  noteRead: vi.fn(),
  noteWrite: vi.fn(),
  projectCardWrite: vi.fn(),
  projectNoteThreads: vi.fn(),
  projectThreadRename: vi.fn(),
  projectRead: vi.fn(),
  projectsList: vi.fn(),
};
vi.mock("@/ipc", () => ({ commands: ipc, events: {} }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn(), open: vi.fn() }));

const { useProjectStore } = await import("./store");
const { useEditorStore } = await import("@/features/editor/store");
const { setActiveEditor, stampEditor } = await import("@/features/editor/editorRef");
const { FrontMatter } = await import("@/features/editor/extensions/aml-nodes");
const { useDeskStore } = await import("@/features/desk/store");
const { threadRef } = await import("@/features/desk/selection");

const ARRIVAL = "Book/one/01 Arrival.md";
const ROAD = "Book/one/02 The road.md";

const item = (path: string, over: Partial<BinderItem> = {}): BinderItem => ({
  path,
  rel: path.slice("Book/".length),
  name: (path.split("/").pop() ?? "").replace(".md", ""),
  kind: "note",
  depth: 1,
  include: true,
  words: 10,
  synopsis: "",
  label: "",
  noteType: "",
  status: "",
  threads: [],
  ...over,
});

const project = (): Project => ({
  path: "Book",
  name: "Book",
  title: "Book",
  target: null,
  deadline: null,
  binder: [
    item("Book/one", { kind: "folder", depth: 0 }),
    item(ARRIVAL, { synopsis: "She arrives.", status: "drafting", threads: ["Main plot"] }),
    item(ROAD),
  ],
  threads: ["Main plot", "The debt"],
  bible: null,
});

const TEXT =
  "---\nsynopsis: She arrives.\nstatus: drafting\nthreads: [Main plot]\n---\n\n# Arrival\n";

let editor: Editor | null = null;

/** Opens `path` in the store and mounts a live editor on it, as `NoteEditor` does. */
async function load(path: string, text: string, mtime: number): Promise<void> {
  ipc.noteRead.mockResolvedValueOnce({
    status: "ok",
    data: { path, text, mtime, size: text.length },
  });
  await useEditorStore.getState().open(path);
  editor?.destroy();
  const { doc, docVersion } = useEditorStore.getState();
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, FrontMatter],
    content: doc,
    onUpdate: ({ editor: e }) => useEditorStore.getState().changed(e.getJSON() as never),
  });
  stampEditor(editor, path, docVersion);
  setActiveEditor(editor);
}

/** The markdown of the last write AML made to `path`. */
const written = (path: string): string =>
  String(ipc.noteWrite.mock.calls.filter((c) => c[0] === path).at(-1)?.[1] ?? "");

beforeEach(() => {
  for (const fn of Object.values(ipc)) fn.mockReset();
  ipc.projectsList.mockReturnValue(ok([]));
  ipc.projectRead.mockImplementation(() => ok(project()));
  ipc.projectCardWrite.mockImplementation(() => ok(project()));
  ipc.projectNoteThreads.mockImplementation(() => ok(project()));
  ipc.projectThreadRename.mockImplementation(() => ok(project()));
  let mtime = 100;
  ipc.noteWrite.mockImplementation((path: string) => {
    mtime += 1;
    return ok({ path, mtime, size: 1 });
  });
  useProjectStore.setState({ current: "Book", project: project(), list: [] });
  useDeskStore.setState({ selection: [] });
});

afterEach(async () => {
  editor?.destroy();
  editor = null;
  setActiveEditor(null);
  await useEditorStore.getState().close();
});

describe("a card edited while its Note is the one in the editor", () => {
  it("is written by the editor, never from Rust", async () => {
    await load(ARRIVAL, TEXT, 7);
    await useProjectStore.getState().card(ARRIVAL, { synopsis: "She reaches the flats." });

    // No second writer: the file did not change under the editor.
    expect(ipc.projectCardWrite).not.toHaveBeenCalled();
    // The editor's own save carried it, against the mtime it read — so nothing to refuse.
    expect(ipc.noteWrite).toHaveBeenCalledTimes(1);
    expect(ipc.noteWrite.mock.calls[0]?.[0]).toBe(ARRIVAL);
    expect(ipc.noteWrite.mock.calls[0]?.[2]).toBe(7);
    expect(written(ARRIVAL)).toContain("synopsis: She reaches the flats.");
    expect(written(ARRIVAL)).toContain("status: drafting");
    expect(written(ARRIVAL)).toContain("# Arrival");
    expect(useEditorStore.getState()).toMatchObject({ dirty: false, conflict: null });
  });

  it("shows on the card at once, without waiting for the index to hear of the save", async () => {
    await load(ARRIVAL, TEXT, 7);
    await useProjectStore.getState().card(ARRIVAL, { status: "revised", label: "Scene" });
    const row = useProjectStore.getState().project?.binder.find((i) => i.path === ARRIVAL);
    expect(row).toMatchObject({ status: "revised", label: "Scene", synopsis: "She arrives." });
  });

  it("is one step to undo, however many of the card's fields it set", async () => {
    await load(ARRIVAL, TEXT, 7);
    await useProjectStore.getState().card(ARRIVAL, { status: "revised", label: "Scene" });
    editor?.commands.undo();
    const yaml = String(editor?.getJSON().content?.[0]?.attrs?.yaml ?? "");
    expect(yaml).toContain("status: drafting");
    expect(yaml).not.toContain("label");
  });

  it("two edits in a row never collide: the second waits for the first to land", async () => {
    await load(ARRIVAL, TEXT, 7);
    const first = useProjectStore.getState().card(ARRIVAL, { status: "revised" });
    const second = useProjectStore.getState().card(ARRIVAL, { synopsis: "Dusk." });
    await Promise.all([first, second]);
    expect(ipc.projectCardWrite).not.toHaveBeenCalled();
    expect(written(ARRIVAL)).toContain("status: revised");
    expect(written(ARRIVAL)).toContain("synopsis: Dusk.");
    // Each write expected the mtime the one before it left.
    expect(ipc.noteWrite.mock.calls.map((c) => c[2])).toEqual([7, 101]);
    expect(useEditorStore.getState().conflict).toBeNull();
  });

  it("its threads are set the same way, and the lanes follow at once", async () => {
    await load(ARRIVAL, TEXT, 7);
    await useProjectStore.getState().noteThreads(ARRIVAL, ["Main plot", "The debt"]);
    expect(ipc.projectNoteThreads).not.toHaveBeenCalled();
    expect(written(ARRIVAL)).toMatch(/threads:\n\s+- Main plot\n\s+- The debt/);
    const row = useProjectStore.getState().project?.binder.find((i) => i.path === ARRIVAL);
    expect(row?.threads).toEqual(["Main plot", "The debt"]);

    // Off every thread: the key goes, rather than staying as an empty list.
    await useProjectStore.getState().noteThreads(ARRIVAL, []);
    expect(written(ARRIVAL)).not.toContain("threads");
    // A lane is the manifest's as well as the documents': it stays until the Project is re-read.
    expect(useProjectStore.getState().project?.threads).toEqual(["Main plot", "The debt"]);
  });
});

describe("a card edited while another Note is in the editor", () => {
  it("is written from Rust, as it always was", async () => {
    await load(ARRIVAL, TEXT, 7);
    await useProjectStore.getState().card(ROAD, { synopsis: "East for three days." });
    expect(ipc.projectCardWrite).toHaveBeenCalledWith(
      "Book",
      ROAD,
      "East for three days.",
      null,
      null,
    );
    expect(ipc.noteWrite).not.toHaveBeenCalled();

    await useProjectStore.getState().noteThreads(ROAD, ["The debt"]);
    expect(ipc.projectNoteThreads).toHaveBeenCalledWith("Book", ROAD, ["The debt"]);
  });

  it("is written from Rust when nothing is in the editor at all", async () => {
    await useProjectStore.getState().card(ARRIVAL, { label: "Scene" });
    expect(ipc.projectCardWrite).toHaveBeenCalledTimes(1);
  });
});

describe("renaming a Thread, which rewrites every document on it", () => {
  it("saves the Note in the editor first, and reads it again afterwards", async () => {
    await load(ARRIVAL, TEXT, 7);
    useDeskStore.setState({ selection: [threadRef("Main plot")] });
    // Something typed and not yet saved when the rename is asked for.
    editor?.commands.insertContentAt(editor.state.doc.content.size, "More.");
    expect(useEditorStore.getState().dirty).toBe(true);
    const renamed = TEXT.replace("[Main plot]", "[The spine]");
    ipc.noteRead.mockResolvedValueOnce({
      status: "ok",
      data: { path: ARRIVAL, text: renamed, mtime: 500, size: renamed.length },
    });

    await useProjectStore.getState().renameThread("Main plot", "The spine");

    // Saved before Rust touched the file, and re-read after: the editor holds what is on
    // disk, with the mtime that is on disk, so its next save is not refused.
    expect(ipc.noteWrite.mock.invocationCallOrder[0]).toBeLessThan(
      ipc.projectThreadRename.mock.invocationCallOrder[0] ?? 0,
    );
    expect(useEditorStore.getState()).toMatchObject({ mtime: 500, dirty: false, conflict: null });
    // The selection follows the Thread to its new name.
    expect(useDeskStore.getState().selection).toEqual([threadRef("The spine")]);
  });
});
