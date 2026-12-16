import { describe, expect, it } from "vitest";
import type { AppearanceRow, BinderItem, Project } from "@/ipc";
import { documentsNaming, isBibleNote, namedIn, positionOf, valuesUsed } from "./projectContext";

function item(rel: string, kind: "note" | "folder", depth: number, over = {}): BinderItem {
  return {
    path: `Book/${rel}`,
    rel,
    name: (rel.split("/").pop() ?? rel).replace(/\.md$/, ""),
    kind,
    depth,
    include: true,
    words: 0,
    synopsis: "",
    label: "",
    noteType: "",
    status: "",
    threads: [],
    ...over,
  };
}

const project: Project = {
  path: "Book",
  name: "Book",
  title: "Book",
  target: null,
  deadline: null,
  binder: [
    item("one", "folder", 0),
    item("one/01.md", "note", 1, { status: "drafting", label: "Scene" }),
    item("one/02.md", "note", 1, { status: "revised" }),
    item("03.md", "note", 0, { status: "drafting" }),
  ],
  threads: [],
  bible: "Book/bible",
};

const anna: AppearanceRow = {
  path: "Book/bible/character/Anna.md",
  title: "Anna",
  type: "character",
  documents: [
    { path: "Book/one/02.md", count: 3 },
    { path: "Book/03.md", count: 1 },
  ],
};
const tom: AppearanceRow = {
  path: "Book/bible/character/Tom.md",
  title: "Tom",
  type: "character",
  documents: [{ path: "Book/one/02.md", count: 5 }],
};

describe("positionOf", () => {
  it("places a document in the book and names its part", () => {
    const p = positionOf(project, "Book/one/02.md");
    expect(p).toMatchObject({ index: 2, total: 3, part: "one" });
    expect(p?.previous?.path).toBe("Book/one/01.md");
    expect(p?.next?.path).toBe("Book/03.md");
  });

  it("knows a document at the top level belongs to no part, and the ends of the book", () => {
    const last = positionOf(project, "Book/03.md");
    expect(last).toMatchObject({ index: 3, part: null, next: null });
    expect(positionOf(project, "Book/one/01.md")?.previous).toBeNull();
  });

  it("is null for anything that is not one of the documents", () => {
    expect(positionOf(project, "Book/bible/character/Anna.md")).toBeNull();
    expect(positionOf(project, "Book/one")).toBeNull();
  });
});

describe("the story bible, from one note's side", () => {
  it("tells a bible note from a document", () => {
    expect(isBibleNote(project, "Book/bible/character/Anna.md")).toBe(true);
    expect(isBibleNote(project, "Book/one/01.md")).toBe(false);
    expect(isBibleNote({ ...project, bible: null }, "Book/bible/x.md")).toBe(false);
  });

  it("lists who a document names, the most-named first", () => {
    expect(namedIn([anna, tom], "Book/one/02.md").map((m) => [m.title, m.count])).toEqual([
      ["Tom", 5],
      ["Anna", 3],
    ]);
    expect(namedIn([anna, tom], "Book/one/01.md")).toEqual([]);
  });

  it("lists the documents that name a bible note, in Binder order", () => {
    expect(documentsNaming(project, anna).map((m) => [m.title, m.count])).toEqual([
      ["02", 3],
      ["03", 1],
    ]);
    expect(documentsNaming(project, undefined)).toEqual([]);
  });
});

describe("valuesUsed", () => {
  it("offers what the Project's cards already say, once each", () => {
    expect(valuesUsed(project, "status")).toEqual(["drafting", "revised"]);
    expect(valuesUsed(project, "label")).toEqual(["Scene"]);
  });
});
