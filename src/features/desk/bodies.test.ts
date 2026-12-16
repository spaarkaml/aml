import type { BinderItem, Project } from "@/ipc";
import {
  describeProgress,
  describeSelection,
  MIXED,
  partShares,
  partSummary,
  progressOf,
  severalOf,
  shared,
  subjectOf,
  threadRun,
} from "./bodies";
import { noteRef, partRef, threadRef } from "./selection";

const part = (rel: string, over: Partial<BinderItem> = {}): BinderItem => ({
  path: `Book/${rel}`,
  rel,
  name: rel.split("/").pop() ?? rel,
  kind: "folder",
  depth: rel.split("/").length - 1,
  include: true,
  words: 0,
  synopsis: "",
  label: "",
  noteType: "",
  status: "",
  threads: [],
  ...over,
});

const doc = (rel: string, words: number, over: Partial<BinderItem> = {}): BinderItem => ({
  ...part(rel),
  path: `Book/${rel}.md`,
  kind: "note",
  words,
  ...over,
});

/** Three parts; the last has nothing on any thread, and one scene is left out of the compile. */
const book = (over: Partial<Project> = {}): Project => ({
  path: "Book",
  name: "Book",
  title: "The Salt Road",
  target: 10_000,
  deadline: null,
  binder: [
    part("one"),
    doc("one/01 Arrival", 2000, {
      status: "revised",
      label: "Scene",
      noteType: "scene",
      threads: ["Main"],
    }),
    doc("one/02 The road", 1000, {
      status: "drafting",
      label: "Scene",
      noteType: "scene",
      threads: ["Main", "Debt"],
    }),
    part("two"),
    doc("two/03 Salt", 500, {
      status: "drafting",
      label: "Reveal",
      noteType: "reveal",
      threads: [],
    }),
    part("three"),
    doc("three/04 Harbour", 1500, { status: "", label: "", threads: ["Debt"], include: false }),
    doc("05 Epilogue", 100, { depth: 0 }),
  ],
  threads: ["Main", "Debt"],
  bible: "Book/bible",
  ...over,
});

const n = (rel: string) => noteRef(`Book/${rel}.md`);

describe("what the Context panel is about", () => {
  it("is the Project when nothing is selected", () => {
    expect(subjectOf([])).toEqual({ kind: "nothing" });
  });

  it("is the one thing selected, whichever kind it is", () => {
    expect(subjectOf([n("one/01 Arrival")])).toEqual({
      kind: "note",
      path: "Book/one/01 Arrival.md",
    });
    expect(subjectOf([threadRef("Debt")])).toEqual({ kind: "thread", name: "Debt" });
    expect(subjectOf([partRef("two")])).toEqual({ kind: "part", rel: "two" });
  });

  it("is several once there is more than one, and ignores what it does not know", () => {
    const refs = [n("one/01 Arrival"), threadRef("Debt")];
    expect(subjectOf(refs)).toEqual({ kind: "several", refs });
    // Something a later AML selects: not this panel's to describe.
    expect(subjectOf([n("one/01 Arrival"), "frobnicate:board#3"])).toEqual({
      kind: "note",
      path: "Book/one/01 Arrival.md",
    });
    expect(subjectOf(["frobnicate:board#3"])).toEqual({ kind: "nothing" });
  });

  it("is an idea, a link or a frame on a Whiteboard, and several with a Note beside it", () => {
    expect(subjectOf(["idea:Book/whiteboards/Ideas.svg#n3"])).toEqual({
      kind: "idea",
      whiteboard: "Book/whiteboards/Ideas.svg",
      id: "n3",
    });
    expect(subjectOf(["link:Book/whiteboards/Ideas.svg#e1"])).toMatchObject({ kind: "link" });
    expect(subjectOf(["frame:Book/whiteboards/Ideas.svg#g1"])).toMatchObject({ kind: "frame" });
    const refs = [n("one/01 Arrival"), "idea:Book/whiteboards/Ideas.svg#n3"];
    expect(subjectOf(refs)).toEqual({ kind: "several", refs });
  });
});

describe("the Project, for a narrow column", () => {
  it("measures the goal in the words a compile would include", () => {
    // 5,100 words in all; the 1,500 left out of the compile are not progress towards the book.
    expect(progressOf(book())).toEqual({ words: 3600, target: 10_000, percent: 36 });
    expect(describeProgress(progressOf(book()))).toBe("3,600 of 10,000 words · 36%");
  });

  it("says only the words when there is no target, and does not cap a target passed", () => {
    expect(describeProgress(progressOf(book({ target: null })))).toBe("3,600 words");
    expect(progressOf(book({ target: 0 })).percent).toBeNull();
    expect(progressOf(book({ target: 1800 })).percent).toBe(200);
    expect(describeProgress(progressOf(null))).toBe("0 words");
  });

  it("gives each part its share of the longest, and the loose documents a line of their own", () => {
    const shares = partShares(book());
    expect(shares.map((s) => [s.name, s.words])).toEqual([
      ["one", 3000],
      ["two", 500],
      ["three", 1500],
      ["Not in a part", 100],
    ]);
    expect(shares[0]?.share).toBe(1);
    expect(shares[2]?.share).toBe(0.5);
    expect(shares[3]?.rel).toBeNull();
    // An empty Project has no bars, and nothing divides by nothing.
    expect(partShares(book({ binder: [] }))).toEqual([]);
  });
});

describe("a Thread", () => {
  it("lists its documents in Binder order and marks the parts it runs through", () => {
    const run = threadRun(book(), "Debt");
    expect(run?.documents.map((d) => d.name)).toEqual(["02 The road", "04 Harbour"]);
    expect(run?.total).toBe(5);
    expect(run?.strip.map((s) => s.present)).toEqual([true, false, true, false]);
    // In two of four columns; quiet for one in the middle and one at the end.
    expect(run?.stats).toEqual({ present: 2, total: 4, longestGap: 1 });
  });

  it("is null once the Project has no such Thread", () => {
    expect(threadRun(book(), "Romance")).toBeNull();
    expect(threadRun(null, "Debt")).toBeNull();
  });
});

describe("a part", () => {
  it("sums every document under it, however deep, and counts their statuses", () => {
    const deep = book({
      binder: [
        part("one"),
        doc("one/a", 100, { status: "done" }),
        part("one/inner"),
        doc("one/inner/b", 50, { status: "done" }),
        doc("one/inner/c", 25),
        part("oneself"),
        doc("oneself/d", 999),
      ],
    });
    const summary = partSummary(deep, "one");
    expect(summary?.documents.map((d) => d.name)).toEqual(["a", "b", "c"]);
    expect(summary?.words).toBe(175);
    expect(summary?.statuses).toEqual([
      { status: "done", documents: 2 },
      { status: "", documents: 1 },
    ]);
    expect(partSummary(deep, "gone")).toBeNull();
  });
});

describe("several things at once", () => {
  it("a value they all share is shown; values that differ are Mixed", () => {
    expect(shared(["drafting", "drafting"])).toEqual({ value: "drafting", mixed: false });
    expect(shared(["drafting", "revised"])).toEqual({ value: "", mixed: true });
    // One with a status and one without do differ: setting it would change one of them.
    expect(shared(["drafting", ""])).toEqual({ value: "", mixed: true });
    expect(shared(["", " "])).toEqual({ value: "", mixed: false });
    expect(shared([])).toEqual({ value: "", mixed: false });
    expect(MIXED).toBe("Mixed");
  });

  it("folds the documents' status, Type, words and threads", () => {
    const several = severalOf(book(), [n("one/01 Arrival"), n("one/02 The road")]);
    expect(several.rows.map((r) => [r.title, r.detail])).toEqual([
      ["01 Arrival", "2,000 words"],
      ["02 The road", "1,000 words"],
    ]);
    expect(several.words).toBe(3000);
    expect(several.status).toEqual({ value: "", mixed: true });
    // Type, not Label: Label is retired (WP-5.12), and what a document's `label:` says is
    // nothing the panel reads or sets any more.
    expect(several.type).toEqual({ value: "scene", mixed: false });
    expect(several.threads).toEqual([
      { name: "Main", on: "all" },
      { name: "Debt", on: "some" },
    ]);
  });

  it("lists a Thread, a part and a bible note beside documents, and sets only the documents", () => {
    const several = severalOf(book(), [
      n("two/03 Salt"),
      threadRef("Debt"),
      partRef("three"),
      noteRef("Book/bible/character/Mara.md"),
    ]);
    expect(several.rows.map((r) => [r.kind, r.title, r.detail])).toEqual([
      ["note", "03 Salt", "500 words"],
      ["thread", "Debt", "Thread"],
      ["part", "three", "Part"],
      ["note", "Mara", "Story bible"],
    ]);
    // Status, Type and threads are a card's: only the one document has a card.
    expect(several.documents.map((d) => d.name)).toEqual(["03 Salt"]);
    expect(several.status).toEqual({ value: "drafting", mixed: false });
    expect(several.threads.map((t) => t.on)).toEqual(["none", "none"]);
  });

  it("with no documents among them there is nothing to set, and nothing claims to be on a thread", () => {
    const several = severalOf(book(), [threadRef("Main"), threadRef("Debt")]);
    expect(several.documents).toEqual([]);
    expect(several.threads.map((t) => t.on)).toEqual(["none", "none"]);
    expect(several.status).toEqual({ value: "", mixed: false });
  });
});

describe("what the status bar says is selected", () => {
  it("names one thing and gives the figure that matters for it", () => {
    expect(describeSelection(book(), [])).toBe("Nothing selected");
    expect(describeSelection(book(), [n("one/01 Arrival")])).toBe("01 Arrival · 2,000 words");
    expect(describeSelection(book(), [threadRef("Debt")])).toBe("Debt · 2 documents");
    expect(describeSelection(book(), [partRef("one")])).toBe("one · 3,000 words");
    expect(describeSelection(book(), [noteRef("Book/bible/character/Mara.md")])).toBe("Mara");
  });

  it("counts several, with their words when any are documents", () => {
    expect(describeSelection(book(), [n("one/01 Arrival"), n("two/03 Salt")])).toBe(
      "2 selected · 2,500 words",
    );
    expect(describeSelection(book(), [threadRef("Main"), threadRef("Debt")])).toBe("2 selected");
  });

  it("still names something the Project no longer has", () => {
    expect(describeSelection(book(), [threadRef("Gone")])).toBe("Gone");
    expect(describeSelection(book(), [partRef("gone")])).toBe("gone");
  });
});
