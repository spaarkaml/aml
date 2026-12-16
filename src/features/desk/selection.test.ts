import {
  boardRef,
  extended,
  noteRef,
  notesIn,
  onlyNote,
  onlyOnBoard,
  parseRef,
  partRef,
  renamed,
  threadRef,
  threadRenamed,
  toggled,
  whiteboardRenamed,
} from "./selection";

const a = noteRef("Book/one/a.md");
const b = noteRef("Book/one/b.md");
const c = noteRef("Book/two/c.md");

describe("references", () => {
  it("name a Note, a Thread or a part, and read back as what they name", () => {
    expect(parseRef(a)).toEqual({ kind: "note", path: "Book/one/a.md" });
    // A Thread's name may hold anything, a colon included.
    expect(parseRef(threadRef("The debt: who pays"))).toEqual({
      kind: "thread",
      name: "The debt: who pays",
    });
    expect(parseRef(partRef("one/inner"))).toEqual({ kind: "part", rel: "one/inner" });
  });

  it("are null when they name nothing this version knows", () => {
    // A later AML may select things this one has never heard of.
    expect(parseRef("frobnicate:whiteboard#7")).toBeNull();
    // A Whiteboard's thing needs the file and the id both.
    expect(parseRef("idea:whiteboard")).toBeNull();
    expect(parseRef("link:#7")).toBeNull();
    expect(parseRef("frame:Book/whiteboards/Plot.svg#")).toBeNull();
    expect(parseRef("note:")).toBeNull();
    expect(parseRef("nonsense")).toBeNull();
  });

  it("say which Notes are selected, and whether exactly one is", () => {
    expect(notesIn([a, threadRef("Main"), b])).toEqual(["Book/one/a.md", "Book/one/b.md"]);
    expect(onlyNote([a])).toBe("Book/one/a.md");
    expect(onlyNote([a, b])).toBeNull();
    expect(onlyNote([threadRef("Main")])).toBeNull();
    expect(onlyNote([])).toBeNull();
  });
});

describe("changing the selection", () => {
  it("a ⇧- or ⌘-click takes one in, and the same again lets it go", () => {
    expect(toggled([a], b)).toEqual([a, b]);
    expect(toggled([a, b], a)).toEqual([b]);
    expect(toggled([], a)).toEqual([a]);
  });

  it("⇧-arrow lengthens a run, and going back over it shortens it again", () => {
    let selection = [a];
    selection = extended(selection, a, b);
    selection = extended(selection, b, c);
    expect(selection).toEqual([a, b, c]);
    // Back onto b: c, the one just left, is let go, and b is where the next arrow starts.
    selection = extended(selection, c, b);
    expect(selection).toEqual([a, b]);
    selection = extended(selection, b, a);
    expect(selection).toEqual([a]);
  });

  it("follows a renamed Note, and everything in a renamed part", () => {
    const selection = [a, c, partRef("one"), threadRef("Main")];
    expect(renamed(selection, "Book/one/a.md", "Book/one/z.md", "Book")).toEqual([
      noteRef("Book/one/z.md"),
      c,
      partRef("one"),
      threadRef("Main"),
    ]);
    expect(renamed(selection, "Book/one", "Book/first", "Book")).toEqual([
      noteRef("Book/first/a.md"),
      c,
      partRef("first"),
      threadRef("Main"),
    ]);
  });

  it("follows a renamed Thread, and lets go of one that was removed", () => {
    const selection = [a, threadRef("Romance")];
    expect(threadRenamed(selection, "Romance", "The debt")).toEqual([a, threadRef("The debt")]);
    expect(threadRenamed(selection, "Romance", "")).toEqual([a]);
    expect(threadRenamed(selection, "Other", "x")).toBe(selection);
  });
});

describe("things on a Whiteboard", () => {
  const file = "Book/whiteboards/Ideas.svg";

  it("are named by the file and the id, whatever the file's name holds", () => {
    expect(parseRef(boardRef("idea", file, "n2"))).toEqual({
      kind: "idea",
      whiteboard: file,
      id: "n2",
    });
    expect(parseRef(boardRef("link", "Book/whiteboards/Act #2.svg", "e1"))).toEqual({
      kind: "link",
      whiteboard: "Book/whiteboards/Act #2.svg",
      id: "e1",
    });
    expect(parseRef(boardRef("frame", file, "g4"))).toMatchObject({ kind: "frame", id: "g4" });
  });

  it("follow their Whiteboard through a rename and are let go of with it", () => {
    const refs = [boardRef("idea", file, "n1"), noteRef("Book/one/a.md")];
    const to = "Book/whiteboards/Plot.svg";
    expect(whiteboardRenamed(refs, file, to)).toEqual([boardRef("idea", to, "n1"), refs[1]]);
    // Nothing of it selected: the same array, so nothing that reads it is told it moved.
    expect(whiteboardRenamed([noteRef("Book/one/a.md")], file, to)).toEqual([
      noteRef("Book/one/a.md"),
    ]);
    expect(onlyOnBoard(refs, to)).toEqual([noteRef("Book/one/a.md")]);
    expect(onlyOnBoard(refs, file)).toBe(refs);
    expect(onlyOnBoard(refs, null)).toEqual([noteRef("Book/one/a.md")]);
  });
});
