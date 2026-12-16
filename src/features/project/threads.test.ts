import { describe, expect, it } from "vitest";
import type { BinderItem, Project } from "@/ipc";
import { groupsOf } from "./project";
import {
  cellOf,
  columnsOf,
  describeStats,
  documentsOn,
  firstLine,
  lanesOf,
  moveBetween,
  NO_THREAD,
  shiftThread,
  threadStats,
  tidyThreads,
  toggleThread,
} from "./threads";

function item(rel: string, threads: string[] = [], patch: Partial<BinderItem> = {}): BinderItem {
  const kind = rel.endsWith(".md") ? "note" : "folder";
  return {
    path: `The Salt Road/${rel}`,
    rel,
    name: rel.split("/").pop()?.replace(/\.md$/, "") ?? rel,
    kind,
    depth: rel.split("/").length - 1,
    include: true,
    words: 0,
    synopsis: "",
    label: "",
    noteType: "",
    status: "",
    threads,
    ...patch,
  };
}

function project(binder: BinderItem[], threads: string[] = []): Project {
  return {
    path: "The Salt Road",
    name: "The Salt Road",
    title: "The Salt Road",
    target: null,
    deadline: null,
    binder,
    threads,
    bible: null,
  };
}

const book = () =>
  project(
    [
      item("Prologue.md", ["Main plot"]),
      item("part one"),
      item("part one/01 Arrival.md", ["Main plot", "Romance"]),
      item("part one/02 The road.md"),
      item("part one/scenes"),
      item("part one/scenes/03 The well.md", ["Romance"]),
      item("part two"),
      item("part two/04 Salt.md", ["Main plot"]),
      item("part three"),
      item("Epilogue.md"),
    ],
    ["Main plot", "Romance", "Mystery"],
  );

/** A book of one part per column, each holding one document that is on the thread or is not. */
const row = (pattern: string) =>
  columnsOf(
    project(
      [...pattern].flatMap((c, i) => {
        const part = String(i).padStart(2, "0");
        return [item(part), item(`${part}/scene.md`, c === "x" ? ["A"] : [])];
      }),
    ),
  );

describe("the columns of the Threads screen", () => {
  it("are the top level of the Binder: a part with its documents, or documents in no part", () => {
    const columns = columnsOf(book());
    expect(columns.map((c) => [c.name, c.documents.map((d) => d.name)])).toEqual([
      ["Not in a part", ["Prologue"]],
      // A sub-part's documents are still this part of the book.
      ["part one", ["01 Arrival", "02 The road", "03 The well"]],
      ["part two", ["04 Salt"]],
      // A part with nothing in it yet is still a place a thread could be missing from.
      ["part three", []],
      ["Not in a part", ["Epilogue"]],
    ]);
    // Two columns with one heading are still two columns.
    expect(new Set(columns.map((c) => c.key)).size).toBe(columns.length);
    expect(columns.map((c) => c.part?.rel ?? null)).toEqual([
      null,
      "part one",
      "part two",
      "part three",
      null,
    ]);
  });

  it("put loose documents that stand together in one column, not one each", () => {
    // A brainstorm of loose cards used to be a table as wide as it had cards.
    const brainstorm = project([item("a.md"), item("b.md"), item("c.md")]);
    expect(columnsOf(brainstorm).map((c) => [c.name, c.documents.map((d) => d.name)])).toEqual([
      ["Documents", ["a", "b", "c"]],
    ]);
    // A part between them is what makes two runs of them.
    const split = project([item("a.md"), item("b.md"), item("one"), item("c.md")]);
    expect(columnsOf(split).map((c) => c.documents.map((d) => d.name))).toEqual([
      ["a", "b"],
      [],
      ["c"],
    ]);
  });

  it("are headed as the Corkboard heads its groups, and are none for nothing", () => {
    const loose = project([item("one"), item("one/a.md"), item("b.md")]);
    expect(columnsOf(loose).map((c) => c.name)).toEqual(groupsOf(loose).map((g) => g.name));
    expect(columnsOf(project([]))).toEqual([]);
    expect(columnsOf(null)).toEqual([]);
  });
});

describe("the lanes", () => {
  it("are the threads in the Project's order, then the lane for documents on none", () => {
    expect(lanesOf(book())).toEqual([
      { thread: "Main plot", name: "Main plot" },
      { thread: "Romance", name: "Romance" },
      { thread: "Mystery", name: "Mystery" },
      { thread: null, name: NO_THREAD },
    ]);
    // With no threads at all there is still somewhere for the documents to be.
    expect(lanesOf(project([item("a.md")]))).toEqual([{ thread: null, name: NO_THREAD }]);
  });

  it("put a document in every lane it is on, and in the last lane only when it is on none", () => {
    const [, partOne] = columnsOf(book());
    if (!partOne) throw new Error("no column");
    expect(cellOf(partOne, "Main plot").map((d) => d.name)).toEqual(["01 Arrival"]);
    expect(cellOf(partOne, "Romance").map((d) => d.name)).toEqual(["01 Arrival", "03 The well"]);
    expect(cellOf(partOne, "Mystery")).toEqual([]);
    expect(cellOf(partOne, null).map((d) => d.name)).toEqual(["02 The road"]);
  });
});

describe("a thread's figures", () => {
  it("count columns, not cards", () => {
    const columns = columnsOf(book());
    // Two Romance cards in part one are one appearance.
    expect(threadStats(columns, "Romance")).toEqual({ present: 1, total: 5, longestGap: 3 });
    expect(threadStats(columns, "Main plot")).toEqual({ present: 3, total: 5, longestGap: 2 });
    expect(threadStats(columns, "Mystery")).toEqual({ present: 0, total: 5, longestGap: 0 });
  });

  it("measure the longest silence once the thread has begun, to the end of the book", () => {
    expect(threadStats(row("x..x....x"), "A").longestGap).toBe(4);
    // What comes before a thread starts is not a gap in it…
    expect(threadStats(row("....xx"), "A")).toEqual({ present: 2, total: 6, longestGap: 0 });
    // …but a thread that never reaches the last act has one.
    expect(threadStats(row("x.x....."), "A").longestGap).toBe(5);
    expect(threadStats(row("xxx"), "A").longestGap).toBe(0);
    expect(threadStats([], "A")).toEqual({ present: 0, total: 0, longestGap: 0 });
  });

  it("read as a line under the lane's name", () => {
    expect(describeStats({ present: 9, total: 24, longestGap: 6 })).toBe(
      "in 9 of 24 · longest gap 6",
    );
    expect(describeStats({ present: 24, total: 24, longestGap: 0 })).toBe("in 24 of 24");
  });

  it("know how many documents a thread is on", () => {
    expect(documentsOn(book(), "Main plot")).toBe(3);
    expect(documentsOn(book(), "Mystery")).toBe(0);
  });
});

describe("dragging a card between lanes", () => {
  it("leaves the thread it came from and joins the one it lands on, in the same place", () => {
    expect(moveBetween(["Main plot", "Romance", "Mystery"], "Romance", "Betrayal")).toEqual([
      "Main plot",
      "Betrayal",
      "Mystery",
    ]);
  });

  it("only joins from the last lane, and only leaves onto it", () => {
    expect(moveBetween([], null, "Romance")).toEqual(["Romance"]);
    expect(moveBetween(["Main plot", "Romance"], "Romance", null)).toEqual(["Main plot"]);
    expect(moveBetween(["Romance"], "Romance", null)).toEqual([]);
  });

  it("does not list a thread twice when the document was already on it", () => {
    expect(moveBetween(["Main plot", "Romance"], "Romance", "Main plot")).toEqual(["Main plot"]);
    expect(moveBetween(["Main plot"], null, "Main plot")).toEqual(["Main plot"]);
  });

  it("changes nothing when the card is dropped where it was", () => {
    expect(moveBetween(["Main plot", "Romance"], "Romance", "Romance")).toEqual([
      "Main plot",
      "Romance",
    ]);
    expect(moveBetween([], null, null)).toEqual([]);
  });
});

describe("the small things", () => {
  it("tick a thread on and off a document", () => {
    expect(toggleThread(["Main plot"], "Romance")).toEqual(["Main plot", "Romance"]);
    expect(toggleThread(["Main plot", "Romance"], "Main plot")).toEqual(["Romance"]);
  });

  it("move a lane one place, and say when it cannot go further", () => {
    const order = ["Main plot", "Romance", "Mystery"];
    expect(shiftThread(order, "Romance", -1)).toEqual(["Romance", "Main plot", "Mystery"]);
    expect(shiftThread(order, "Romance", 1)).toEqual(["Main plot", "Mystery", "Romance"]);
    expect(shiftThread(order, "Main plot", -1)).toBeNull();
    expect(shiftThread(order, "Mystery", 1)).toBeNull();
    expect(shiftThread(order, "Nowhere", 1)).toBeNull();
  });

  it("keep names trimmed, compared exactly and listed once", () => {
    expect(tidyThreads([" Main plot ", "", "main plot", "Main plot", "  "])).toEqual([
      "Main plot",
      "main plot",
    ]);
  });

  it("show the first line of a synopsis that has something on it", () => {
    expect(firstLine("\n  She reaches the flats.  \nThen the well.")).toBe(
      "She reaches the flats.",
    );
    expect(firstLine("")).toBe("");
  });
});
