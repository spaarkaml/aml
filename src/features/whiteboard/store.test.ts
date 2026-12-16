import { vi } from "vitest";

// A disk in memory that keeps the Rust side's one rule: a write must name the mtime it read.
const disk = new Map<string, { text: string; mtime: number }>();
let clock = 1000;
const written: string[] = [];
const ipc = {
  whiteboardNew: vi.fn(),
  whiteboardRead: vi.fn(),
  whiteboardWrite: vi.fn(),
  whiteboardRename: vi.fn(),
  whiteboardTrash: vi.fn(),
  whiteboardsList: vi.fn(),
  whiteboardsFollowRename: vi.fn(),
};
const notes = {
  makeNote: vi.fn(),
  openNote: vi.fn(),
  takeThePage: vi.fn(),
};
vi.mock("@/ipc", () => ({ commands: ipc, events: {} }));
vi.mock("./notes", () => notes);

const { useWhiteboardStore, AUTOSAVE_MS } = await import("./store");
const { emptyBoard } = await import("@/features/diagram/model");
const { whiteboardToSvg } = await import("@/features/diagram/export");

const s = () => useWhiteboardStore.getState();
const PATH = "Book/whiteboards/Ideas.svg";
const ok = <T>(data: T) => ({ status: "ok" as const, data });

function install() {
  ipc.whiteboardNew.mockImplementation(async (project: string, name: string) =>
    ok({ name, path: `${project}/whiteboards/${name}.svg`, mtime: 0 }),
  );
  ipc.whiteboardsList.mockResolvedValue(ok([]));
  ipc.whiteboardRead.mockImplementation(async (path: string) => {
    const f = disk.get(path);
    if (!f) return { status: "error" as const, error: { kind: "notFound", detail: path } };
    return ok({ name: "Ideas", path, text: f.text, mtime: f.mtime });
  });
  ipc.whiteboardWrite.mockImplementation(
    async (path: string, text: string, expected: number | null) => {
      const f = disk.get(path);
      if ((f?.mtime ?? null) !== expected) {
        return { status: "error" as const, error: { kind: "conflict", diskMtime: f?.mtime ?? 0 } };
      }
      clock += 10;
      disk.set(path, { text, mtime: clock });
      written.push(path);
      return ok({ name: "Ideas", path, mtime: clock });
    },
  );
}

/** Somebody else's write: the file changes and its mtime moves. */
function elsewhere(path: string, text: string) {
  clock += 10;
  disk.set(path, { text, mtime: clock });
}

async function fresh() {
  vi.useFakeTimers();
  disk.clear();
  written.length = 0;
  for (const fn of [...Object.values(ipc), ...Object.values(notes)]) fn.mockReset();
  install();
  await s().close();
  await s().create("Book", "Ideas");
  s().setFacts(null);
}

beforeEach(fresh);
afterEach(async () => {
  await vi.runAllTimersAsync();
  await s().close();
  vi.useRealTimers();
});

describe("the Whiteboard's acts", () => {
  it("adds an idea, selects it, and links it from another", () => {
    const a = s().addIdea("first", { x: 0, y: 0 });
    expect(a).toBe("n1");
    expect(s().selection).toEqual([{ kind: "node", id: "n1" }]);
    const b = s().addIdea("second", undefined, "n1");
    expect(b).toBe("n2");
    expect(s().doc.edges).toHaveLength(1);
    expect(s().doc.edges[0]).toMatchObject({ from: "n1", to: "n2" });
    // Beside, not on top.
    const [one, two] = s().doc.nodes;
    expect(two && one && two.x).toBeGreaterThan((one?.x ?? 0) + (one?.w ?? 0));
    s().undo();
    expect(s().doc.nodes).toHaveLength(1);
    expect(s().doc.edges).toHaveLength(0);
  });

  it("has nowhere to put an idea with no Whiteboard open", async () => {
    await s().close();
    s().setEditing(null);
    expect(s().addIdea("nothing")).toBeNull();
    expect(s().placeNote("Book/a.md")).toBeNull();
  });

  it("places a Note once, as a card with its ref, and selects it again rather than twice", () => {
    const id = s().placeNote("Book/part one/01 Arrival.md", { x: 40, y: 40 });
    expect(id).toBe("n1");
    expect(s().doc.nodes[0]).toMatchObject({
      kind: "card",
      ref: "part one/01 Arrival.md",
      text: "01 Arrival",
    });
    s().select([]);
    expect(s().placeNote("Book/part one/01 Arrival.md")).toBe("n1");
    expect(s().doc.nodes).toHaveLength(1);
    expect(s().selection).toEqual([{ kind: "node", id: "n1" }]);
    // Another Project's Note, or the Project folder itself, is not this Whiteboard's to hold.
    expect(s().placeNote("Other/a.md")).toBeNull();
    expect(s().placeNote("Book")).toBeNull();
    s().undo();
    expect(s().doc.nodes).toHaveLength(0);
  });

  it("takes card ids and a stage's selection alike, and ignores ids that are not there", () => {
    s().addIdea("a", { x: 0, y: 0 });
    s().addIdea("b", { x: 300, y: 0 });
    s().select(["n1", "n2", "zzz"]);
    expect(s().selection).toEqual([
      { kind: "node", id: "n1" },
      { kind: "node", id: "n2" },
    ]);
    s().select([{ kind: "node", id: "n2" }]);
    expect(s().selection).toEqual([{ kind: "node", id: "n2" }]);
  });

  it("makes a Note from an idea: title and synopsis, the card stays, one undo brings the idea back", async () => {
    s().addIdea("The bridge\nIt is out.\nAnd the river is up.", { x: 80, y: 120 });
    s().addIdea("other", { x: 400, y: 120 }, "n1");
    notes.makeNote.mockResolvedValue("Book/part one/The bridge.md");
    const made = await s().makeNote("n1", { kind: "part", rel: "part one" });
    expect(made).toBe("Book/part one/The bridge.md");
    expect(notes.makeNote).toHaveBeenCalledWith(
      "Book",
      { kind: "part", rel: "part one" },
      "The bridge",
      "It is out. And the river is up.",
    );
    const card = s().doc.nodes.find((n) => n.id === "n1");
    expect(card).toMatchObject({
      kind: "card",
      x: 80,
      y: 120,
      ref: "part one/The bridge.md",
      text: "The bridge",
      sub: "It is out. And the river is up.",
    });
    // Its link is where it was.
    expect(s().doc.edges).toHaveLength(1);

    s().undo();
    expect(s().doc.nodes.find((n) => n.id === "n1")).toMatchObject({
      kind: "idea",
      text: "The bridge\nIt is out.\nAnd the river is up.",
    });
    // The Note was made by the ordinary command, and nothing here ever asks to remove it.
    expect(notes.makeNote).toHaveBeenCalledTimes(1);
    for (const fn of Object.values(ipc)) {
      expect(fn.mock.calls.every((c) => c[0] !== "Book/part one/The bridge.md")).toBe(true);
    }
    expect(ipc.whiteboardTrash).not.toHaveBeenCalled();
  });

  it("leaves an idea an idea when its Note could not be made", async () => {
    s().addIdea("Title", { x: 0, y: 0 });
    notes.makeNote.mockResolvedValue(null);
    expect(await s().makeNote("n1", { kind: "bible", type: "place" })).toBeNull();
    expect(s().doc.nodes[0]?.kind).toBe("idea");
    expect(s().error).toMatch(/could not be made/);
    // An empty idea has no title to make a Note of; a card is not an idea.
    s().addIdea("", { x: 300, y: 0 });
    expect(await s().makeNote("n2", { kind: "part", rel: "" })).toBeNull();
    s().placeNote("Book/x.md", { x: 600, y: 0 });
    expect(await s().makeNote("n3", { kind: "part", rel: "" })).toBeNull();
    expect(notes.makeNote).toHaveBeenCalledTimes(1);
  });

  it("starts an idea, chains Return below and Tab linked, with one undo for each", () => {
    s().startIdea({ x: 0, y: 0 });
    const first = s().editing;
    expect(first).toBe("n1");
    s().patchNode("n1", { text: "one" }, "text:node:n1");
    s().chain("n1", "below");
    expect(s().editing).toBe("n2");
    s().patchNode("n2", { text: "two" }, "text:node:n2");
    s().chain("n2", "linked");
    expect(s().editing).toBe("n3");
    s().patchNode("n3", { text: "three" }, "text:node:n3");
    s().setEditing(null);
    expect(s().doc.nodes.map((n) => n.text)).toEqual(["one", "two", "three"]);
    expect(s().doc.edges).toEqual([expect.objectContaining({ from: "n2", to: "n3" })]);
    const [n1, n2] = s().doc.nodes;
    expect(n2?.x).toBe(n1?.x);
    expect((n2?.y ?? 0) > (n1?.y ?? 0)).toBe(true);

    s().undo();
    expect(s().doc.nodes).toHaveLength(2);
    expect(s().doc.edges).toHaveLength(0);
  });

  it("drops an idea left empty, with nothing to undo, and Return on an empty one ends the run", () => {
    s().startIdea({ x: 0, y: 0 });
    s().setEditing(null);
    expect(s().doc.nodes).toHaveLength(0);
    expect(s().history.past).toHaveLength(0);
    s().startIdea({ x: 0, y: 0 });
    s().chain("n1", "below");
    expect(s().editing).toBeNull();
    expect(s().doc.nodes).toHaveLength(0);
  });

  it("moves the selection to the nearest card that way", () => {
    s().addIdea("a", { x: 0, y: 0 });
    s().addIdea("b", { x: 400, y: 0 });
    s().addIdea("c", { x: 0, y: 300 });
    s().select(["n1"]);
    s().step("right");
    expect(s().selection).toEqual([{ kind: "node", id: "n2" }]);
    s().step("right");
    expect(s().selection).toEqual([{ kind: "node", id: "n2" }]);
    s().select(["n1"]);
    s().step("down");
    expect(s().selection).toEqual([{ kind: "node", id: "n3" }]);
  });
});

describe("saving itself", () => {
  it("makes no file until something is on the Whiteboard", async () => {
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 3);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
    expect(await s().save()).toBe(true);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
  });

  it("writes a moment after a change, with the mtime it holds, and not again for nothing", async () => {
    s().addIdea("one", { x: 0, y: 0 });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 10);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(ipc.whiteboardWrite).toHaveBeenCalledTimes(1);
    expect(ipc.whiteboardWrite.mock.calls[0]?.[0]).toBe(PATH);
    expect(ipc.whiteboardWrite.mock.calls[0]?.[2]).toBeNull();
    expect(s().dirty).toBe(false);
    const mtime = s().mtime;
    expect(mtime).not.toBeNull();

    s().addIdea("two", { x: 300, y: 0 });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
    expect(ipc.whiteboardWrite).toHaveBeenCalledTimes(2);
    expect(ipc.whiteboardWrite.mock.calls[1]?.[2]).toBe(mtime);
    // Saving what is already saved writes nothing, and the second save is the same text.
    expect(await s().save()).toBe(true);
    expect(ipc.whiteboardWrite).toHaveBeenCalledTimes(2);
    expect(disk.get(PATH)?.text).toBe(whiteboardToSvg(s().doc));
  });

  it("does not write an idea that has been opened and has no word in it yet", async () => {
    s().startIdea({ x: 0, y: 0 });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 3);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
    s().patchNode("n1", { text: "a" }, "text:node:n1");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
    expect(ipc.whiteboardWrite).toHaveBeenCalledTimes(1);
  });

  it("never loses the last change when it is left, and never writes it to another file", async () => {
    s().addIdea("kept", { x: 0, y: 0 });
    expect(await s().close()).toBe(true);
    expect(disk.get(PATH)?.text).toContain("kept");
    expect(s().path).toBeNull();

    // Switching to another Whiteboard saves this one first, to this one's file.
    disk.set("Book/whiteboards/Other.svg", {
      text: whiteboardToSvg(emptyBoard()),
      mtime: 5,
    });
    await s().open(PATH);
    s().addIdea("changed just now", { x: 300, y: 0 });
    expect(await s().open("Book/whiteboards/Other.svg")).toBe(true);
    expect(s().path).toBe("Book/whiteboards/Other.svg");
    expect(disk.get(PATH)?.text).toContain("changed just now");
    expect(disk.get("Book/whiteboards/Other.svg")?.text).not.toContain("changed just now");
    expect(disk.get("Book/whiteboards/Other.svg")?.mtime).toBe(5);
    expect(written.filter((p) => p === "Book/whiteboards/Other.svg")).toHaveLength(0);
  });

  it("finishes a label that is still open before it leaves", async () => {
    s().startIdea({ x: 0, y: 0 });
    s().patchNode("n1", { text: "typed, not yet done" }, "text:node:n1");
    expect(await s().close()).toBe(true);
    expect(disk.get(PATH)?.text).toContain("typed, not yet done");
  });

  it("does not let a write that finishes after leaving touch the next Whiteboard", async () => {
    let release: (v: unknown) => void = () => undefined;
    ipc.whiteboardWrite.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    s().addIdea("slow", { x: 0, y: 0 });
    const closing = s().close();
    await vi.advanceTimersByTimeAsync(0);
    release(ok({ name: "Ideas", path: PATH, mtime: 77 }));
    await closing;
    expect(s().path).toBeNull();
    expect(s().mtime).toBeNull();
  });

  it("lets go without writing when its Folio is gone, so a timer cannot write into the next one", async () => {
    s().addIdea("orphan", { x: 0, y: 0 });
    s().forget();
    expect(s().path).toBeNull();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 3);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
  });

  it("stays open, once, when the disk will not take the file", async () => {
    ipc.whiteboardWrite.mockResolvedValue({
      status: "error",
      error: { kind: "io", detail: "disk full" },
    });
    s().addIdea("precious", { x: 0, y: 0 });
    expect(await s().close()).toBe(false);
    expect(s().path).toBe(PATH);
    expect(s().error).toMatch(/disk full/);
    expect(s().doc.nodes).toHaveLength(1);
    // Said once: a second try to leave is allowed.
    expect(await s().close()).toBe(true);
  });
});

describe("a file that changes underneath", () => {
  async function savedWith(text: string) {
    s().addIdea(text, { x: 0, y: 0 });
    await s().save();
  }

  it("reloads when there is nothing unsaved", async () => {
    await savedWith("mine");
    const theirs = emptyBoard();
    elsewhere(
      PATH,
      whiteboardToSvg({
        ...theirs,
        nodes: [
          { id: "n1", kind: "idea", x: 0, y: 0, w: 168, h: 40, tone: "blue", text: "theirs" },
        ],
      }),
    );
    await s().changedOnDisk([PATH]);
    expect(s().doc.nodes[0]?.text).toBe("theirs");
    expect(s().stale).toBe(false);
    expect(s().mtime).toBe(disk.get(PATH)?.mtime);
  });

  it("ignores the report of its own write, and changes elsewhere in the Folio", async () => {
    await savedWith("mine");
    const doc = s().doc;
    await s().changedOnDisk([PATH]);
    await s().changedOnDisk(["Book/part one/01 Arrival.md"]);
    expect(s().doc).toBe(doc);
    expect(ipc.whiteboardRead).toHaveBeenCalledTimes(1);
  });

  it("tells once when there are unsaved changes, writes nothing, and offers the two choices", async () => {
    await savedWith("mine");
    elsewhere(PATH, disk.get(PATH)?.text.replace("mine", "theirs") ?? "");
    const theirText = disk.get(PATH)?.text;
    s().addIdea("unsaved", { x: 300, y: 0 });
    await s().changedOnDisk([PATH]);
    expect(s().stale).toBe(true);
    // The autosave that follows is refused locally: nothing goes to the disk.
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 3);
    expect(written).toHaveLength(1);
    expect(disk.get(PATH)?.text).toBe(theirText);
    // Leaving is not an answer.
    expect(await s().close()).toBe(false);
    expect(s().path).toBe(PATH);

    // Reload takes theirs and gives up the unsaved idea.
    await s().reload();
    expect(s().stale).toBe(false);
    expect(s().doc.nodes.map((n) => n.text)).toEqual(["theirs"]);
    expect(s().dirty).toBe(false);
  });

  it("refuses a write against a stale mtime even when the stage did not hear of the change", async () => {
    await savedWith("mine");
    elsewhere(PATH, disk.get(PATH)?.text ?? "");
    const theirs = disk.get(PATH)?.text;
    s().addIdea("unsaved", { x: 300, y: 0 });
    expect(await s().save()).toBe(false);
    expect(s().stale).toBe(true);
    expect(disk.get(PATH)?.text).toBe(theirs);
  });

  it("keeps mine when asked: takes the new mtime and writes", async () => {
    await savedWith("mine");
    elsewhere(PATH, disk.get(PATH)?.text.replace("mine", "theirs") ?? "");
    s().addIdea("unsaved", { x: 300, y: 0 });
    await s().changedOnDisk([PATH]);
    expect(s().stale).toBe(true);
    await s().keepMine();
    expect(s().stale).toBe(false);
    expect(disk.get(PATH)?.text).toContain("unsaved");
    expect(disk.get(PATH)?.text).toContain("mine");
    expect(s().dirty).toBe(false);
  });

  it("is only asked about when it has something to lose: a file that is gone is closed", async () => {
    await savedWith("mine");
    disk.delete(PATH);
    await s().changedOnDisk([PATH]);
    expect(s().path).toBeNull();
  });
});

describe("leaving for good, when nobody can be asked", () => {
  it("saves and lets go", async () => {
    s().addIdea("last word", { x: 0, y: 0 });
    await s().leave();
    expect(s().path).toBeNull();
    expect(disk.get(PATH)?.text).toContain("last word");
  });

  it("writes work that cannot go over a changed file beside it, and leaves that file alone", async () => {
    s().addIdea("first", { x: 0, y: 0 });
    await s().save();
    elsewhere(PATH, "theirs");
    s().addIdea("mine", { x: 0, y: 200 });
    ipc.whiteboardNew.mockResolvedValue(
      ok({ name: "Ideas 2", path: "Book/whiteboards/Ideas 2.svg", mtime: 0 }),
    );
    await s().leave();
    expect(disk.get(PATH)?.text).toBe("theirs");
    expect(disk.get("Book/whiteboards/Ideas 2.svg")?.text).toContain("mine");
    expect(s().path).toBeNull();
  });
});

describe("opening a file", () => {
  it("never opens, and so never overwrites, a file it cannot read", async () => {
    await s().close();
    disk.set(PATH, { text: "<svg>somebody else's picture</svg>", mtime: 9 });
    expect(await s().open(PATH)).toBe(false);
    expect(s().path).toBeNull();
    await s().save();
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
    expect(disk.get(PATH)?.text).toBe("<svg>somebody else's picture</svg>");

    ipc.whiteboardRead.mockResolvedValue({
      status: "error",
      error: { kind: "notText", detail: PATH },
    });
    expect(await s().open(PATH)).toBe(false);
    expect(ipc.whiteboardWrite).not.toHaveBeenCalled();
  });

  it("opens a Whiteboard as a board, and saves it back unchanged", async () => {
    await s().addIdea("one", { x: 0, y: 0 });
    await s().close();
    const text = disk.get(PATH)?.text ?? "";
    await s().open(PATH);
    expect(s().doc.board).toBe(true);
    expect(s().dirty).toBe(false);
    expect(await s().save()).toBe(true);
    expect(ipc.whiteboardWrite).toHaveBeenCalledTimes(1);
    expect(disk.get(PATH)?.text).toBe(text);
  });
});
