import { describe, expect, it, vi } from "vitest";
import type { BinderItem, NoteType, Project } from "@/ipc";

vi.mock("@/ipc", () => ({ commands: {}, events: {} }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn(), open: vi.fn() }));

const { cardColours, colourValue } = await import("./ColourBy");
const { migrateProject } = await import("./store");
const { nextOutlineSort, outlineLabel, outlineRows, outlineSort, sortOutline, DEFAULT_COLUMNS } =
  await import("./outline");
const { neighbourLane } = await import("./threads");
const { shiftOrder } = await import("./project");
const { columnLabel } = await import("@/features/views/view");

const item = (rel: string, over: Partial<BinderItem> = {}): BinderItem => ({
  path: `Book/${rel}`,
  rel,
  name: rel.split("/").pop()?.replace(/\.md$/, "") ?? rel,
  kind: rel.endsWith(".md") ? "note" : "folder",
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

const book = (binder: BinderItem[]): Project => ({
  path: "Book",
  name: "Book",
  title: "Book",
  target: null,
  deadline: null,
  binder,
  threads: [],
  bible: null,
});

const parts = () =>
  book([
    item("one"),
    item("one/a.md", { words: 30, status: "draft", noteType: "scene" }),
    item("one/b.md", { words: 10, status: "revised" }),
    item("one/c.md", { words: 20, include: false }),
    item("two"),
    item("two/d.md", { words: 5, noteType: "scene" }),
    item("e.md", { words: 7 }),
  ]);

describe("moving documents with the ⌥-arrows", () => {
  it("moves a document one place within its part, in either direction", () => {
    const p = parts();
    expect(shiftOrder(p, ["one/b.md"], -1)).toEqual([
      "one",
      "one/b.md",
      "one/a.md",
      "one/c.md",
      "two",
      "two/d.md",
      "e.md",
    ]);
    expect(shiftOrder(p, ["one/b.md"], 1)).toEqual([
      "one",
      "one/a.md",
      "one/c.md",
      "one/b.md",
      "two",
      "two/d.md",
      "e.md",
    ]);
  });

  it("stops at the edge of its part: crossing into another would move a file", () => {
    const p = parts();
    expect(shiftOrder(p, ["one/a.md"], -1)).toBeNull();
    expect(shiftOrder(p, ["one/c.md"], 1)).toBeNull();
    expect(shiftOrder(p, ["two/d.md"], 1)).toBeNull();
  });

  it("steps over a whole part at the top level, and leaves a part itself alone", () => {
    const p = parts();
    // `e.md` is loose at the top, after part two; one place earlier is before all of it.
    expect(shiftOrder(p, ["e.md"], -1)).toEqual([
      "one",
      "one/a.md",
      "one/b.md",
      "one/c.md",
      "e.md",
      "two",
      "two/d.md",
    ]);
    expect(shiftOrder(p, ["one"], 1)).toBeNull();
  });

  it("moves a selected run together, in the order it had", () => {
    const p = parts();
    expect(shiftOrder(p, ["one/b.md", "one/c.md"], -1)).toEqual([
      "one",
      "one/b.md",
      "one/c.md",
      "one/a.md",
      "two",
      "two/d.md",
      "e.md",
    ]);
    // A run already at the edge has nowhere to go.
    expect(shiftOrder(p, ["one/a.md", "one/b.md"], -1)).toBeNull();
  });
});

describe("the Outliner's rows", () => {
  it("are the documents in Binder order, with a part's name on its first row", () => {
    const rows = outlineRows(parts(), DEFAULT_COLUMNS, new Map());
    expect(rows.map((r) => [r.rel, r.part])).toEqual([
      ["one/a.md", "one"],
      ["one/b.md", null],
      ["one/c.md", null],
      ["two/d.md", "two"],
      ["e.md", "Not in a part"],
    ]);
  });

  it("say nothing of parts in a Project that has none", () => {
    const rows = outlineRows(book([item("a.md"), item("b.md")]), DEFAULT_COLUMNS, new Map());
    expect(rows.map((r) => r.part)).toEqual([null, null]);
  });

  it("read In compile from the Binder's tick, and a key the Binder lacks from the index", () => {
    const extras = new Map([["Book/one/a.md", new Map([["target_words", ["2000"]]])]]);
    const rows = outlineRows(parts(), ["compile", "target_words", "type"], extras);
    expect(rows[0]?.cells).toEqual([["1"], ["2000"], ["scene"]]);
    expect(rows[2]?.cells).toEqual([["0"], [], []]);
  });

  it("names its own two columns and leaves the rest to a View's naming", () => {
    expect(outlineLabel("compile", columnLabel)).toBe("In compile");
    expect(outlineLabel("target_words", columnLabel)).toBe("Target");
    expect(outlineLabel("pov", columnLabel)).toBe("Pov");
  });
});

describe("sorting the Outliner", () => {
  it("goes ascending, then descending, then back to Binder order", () => {
    let sort = "";
    sort = nextOutlineSort(sort, "words");
    expect(sort).toBe("words");
    sort = nextOutlineSort(sort, "words");
    expect(sort).toBe("-words");
    sort = nextOutlineSort(sort, "words");
    expect(sort).toBe("");
    // Another column starts again from ascending.
    expect(nextOutlineSort("-words", "status")).toBe("status");
    expect(outlineSort("")).toEqual({ key: "", descending: false });
    expect(outlineSort("-words")).toEqual({ key: "words", descending: true });
  });

  it("sorts numbers as numbers, puts empty cells last either way, and keeps ties in order", () => {
    const columns = ["status", "words"];
    const rows = outlineRows(parts(), columns, new Map());
    const by = (sort: string) => sortOutline(rows, columns, sort).map((r) => r.rel);
    expect(by("words")).toEqual(["two/d.md", "e.md", "one/b.md", "one/c.md", "one/a.md"]);
    expect(by("-words")).toEqual(["one/a.md", "one/c.md", "one/b.md", "e.md", "two/d.md"]);
    // Statuses: "draft", "revised", then the three that have none, in Binder order.
    expect(by("status")).toEqual(["one/a.md", "one/b.md", "one/c.md", "two/d.md", "e.md"]);
    expect(by("-status")).toEqual(["one/b.md", "one/a.md", "one/c.md", "two/d.md", "e.md"]);
    expect(by("")).toEqual(rows.map((r) => r.rel));
    expect(by("title")).toEqual(["one/a.md", "one/b.md", "one/c.md", "two/d.md", "e.md"]);
  });
});

describe("colouring a card by Type", () => {
  const types = [
    { id: "scene", name: "Scene", colour: "#112233" },
    { id: "interview", name: "Interview", colour: "#445566" },
  ] as NoteType[];

  it("uses the colour the Type already has, and none for a document with no Type", () => {
    const colours = cardColours(parts(), "type", types);
    expect([...colours.entries()]).toEqual([["scene", "#112233"]]);
    expect(colours.get(colourValue(item("x.md"), "type"))).toBeUndefined();
  });

  it("is still the hashed scale for a status, and nothing for None", () => {
    expect([...cardColours(parts(), "status", types).keys()].sort()).toEqual(["draft", "revised"]);
    expect(cardColours(parts(), "none", types).size).toBe(0);
  });
});

describe("a device that coloured by Label", () => {
  it("colours by Type, and nothing else it had is touched", () => {
    expect(migrateProject({ colourBy: "label", byFolio: { a: "Book" } }, 1)).toEqual({
      colourBy: "type",
      byFolio: { a: "Book" },
    });
    expect(migrateProject({ colourBy: "status" }, 1)).toEqual({ colourBy: "status" });
    expect(migrateProject({ colourBy: "none" }, 1)).toEqual({ colourBy: "none" });
  });
});

describe("the lane a card is sent to", () => {
  const lanes = ["Main", "Romance", null];
  it("is the next one down or up, and nowhere past the ends", () => {
    expect(neighbourLane(lanes, "Main", 1)).toBe("Romance");
    expect(neighbourLane(lanes, "Romance", 1)).toBeNull();
    expect(neighbourLane(lanes, null, -1)).toBe("Romance");
    expect(neighbourLane(lanes, "Main", -1)).toBeUndefined();
    expect(neighbourLane(lanes, null, 1)).toBeUndefined();
    expect(neighbourLane(lanes, "Gone", 1)).toBeUndefined();
  });
});
