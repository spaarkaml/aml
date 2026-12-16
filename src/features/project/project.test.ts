import { describe, expect, it } from "vitest";
import type { BinderItem, Project } from "@/ipc";
import {
  ALL_LOOSE,
  binderShows,
  binderWith,
  CARD_COLOURS,
  cardColour,
  colourScale,
  dropPlan,
  groupsOf,
  LOOSE,
  nestPlan,
  orderWith,
  renamePlan,
  statsOf,
  statusesOf,
  valuesOf,
} from "./project";
import { titleOf } from "./split";

function item(rel: string, patch: Partial<BinderItem> = {}): BinderItem {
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
    threads: [],
    ...patch,
  };
}

function project(binder: BinderItem[]): Project {
  return {
    path: "The Salt Road",
    name: "The Salt Road",
    title: "The Salt Road",
    target: null,
    deadline: null,
    binder,
    threads: [],
    bible: null,
  };
}

const book = () =>
  project([
    item("part one"),
    item("part one/01 Arrival.md", { words: 400, status: "drafting", label: "Scene" }),
    item("part one/02 The road.md", { words: 600, status: "drafting", include: false }),
    item("part two"),
    item("part two/03 Salt.md", { words: 250, status: "revised" }),
  ]);

describe("what a Project adds up to", () => {
  it("counts documents, parts and the words a compile would take", () => {
    const stats = statsOf(book());
    expect(stats).toEqual({
      documents: 3,
      parts: 2,
      words: 1250,
      // The excluded document's words are still the Project's; they are simply not the book's.
      includedWords: 650,
      excluded: 1,
    });
    expect(statsOf(null).words).toBe(0);
  });

  it("groups documents under their part, with a group for what comes before the first", () => {
    const loose = project([item("front matter.md", { words: 30 }), ...book().binder]);
    const groups = groupsOf(loose);
    expect(groups.map((g) => g.part?.name ?? null)).toEqual([null, "part one", "part two"]);
    expect(groups.map((g) => g.words)).toEqual([30, 1000, 250]);
    expect(groups[1]?.items.map((i) => i.name)).toEqual(["01 Arrival", "02 The road"]);
  });

  it("heads documents in no part by what they are, wherever in the book they stand", () => {
    // After the last part is not "before the first part", which is what this used to say.
    const after = project([...book().binder, item("notes.md"), item("ideas.md")]);
    expect(groupsOf(after).map((g) => [g.name, g.items.length])).toEqual([
      ["part one", 2],
      ["part two", 1],
      [LOOSE, 2],
    ]);
    // With no parts at all, "not in a part" would be every document there is.
    expect(groupsOf(project([item("a.md"), item("b.md")])).map((g) => g.name)).toEqual([ALL_LOOSE]);
  });

  it("offers the labels and statuses already in use, each once", () => {
    const p = project([
      item("a.md", { status: "revised", label: "Scene" }),
      item("b.md", { status: " drafting ", label: "scene" }),
      item("c.md", { status: "drafting" }),
      item("part", { status: "not a document" }),
    ]);
    expect(valuesOf(p, "status")).toEqual(["drafting", "revised"]);
    // The first spelling met is the one offered, so the list steers towards it.
    expect(valuesOf(p, "label")).toEqual(["Scene"]);
    expect(valuesOf(null, "label")).toEqual([]);
  });

  it("counts by status, most words first, with the unset ones last", () => {
    const rows = statusesOf(
      project([
        item("a.md", { words: 10, status: "revised" }),
        item("b.md", { words: 90 }),
        item("c.md", { words: 50, status: "drafting" }),
        item("d.md", { words: 5, status: "drafting" }),
      ]),
    );
    expect(rows).toEqual([
      { status: "drafting", documents: 2, words: 55 },
      { status: "revised", documents: 1, words: 10 },
      { status: "", documents: 1, words: 90 },
    ]);
  });

  it("gives a label the same colour everywhere, and no colour to nothing", () => {
    expect(cardColour("Scene")).toBe(cardColour("scene "));
    expect(cardColour("Scene")).not.toBe(cardColour("Interview"));
    expect(cardColour("  ")).toBeNull();
  });
});

describe("a new item's place in the Binder", () => {
  it("is the end of the part it was added to, under that part's last document", () => {
    const nested = project([
      item("part one"),
      item("part one/01.md"),
      item("part one/scenes"),
      item("part one/scenes/02.md"),
      item("part two"),
    ]);
    expect(orderWith(nested, "part one/New.md", "part one")).toEqual([
      "part one",
      "part one/01.md",
      "part one/scenes",
      "part one/scenes/02.md",
      "part one/New.md",
      "part two",
    ]);
    // A part with nothing in it yet takes its first.
    expect(orderWith(nested, "part two/New.md", "part two").slice(-2)).toEqual([
      "part two",
      "part two/New.md",
    ]);
  });

  it("is last of all at the top of the Project, or after the loose documents it joined", () => {
    const p = project([item("a.md"), item("b.md"), item("part one"), item("part one/01.md")]);
    expect(orderWith(p, "New.md", "")).toEqual([
      "a.md",
      "b.md",
      "part one",
      "part one/01.md",
      "New.md",
    ]);
    // Added among the documents before the part, it stays with them — named by any of them.
    expect(orderWith(p, "New.md", "", "a.md")).toEqual([
      "a.md",
      "b.md",
      "New.md",
      "part one",
      "part one/01.md",
    ]);
    // An anchor that is no longer there is no reason to fail: last of all.
    expect(orderWith(p, "New.md", "", "gone.md").at(-1)).toBe("New.md");
  });

  it("lists it once when the Binder has already found it in the folder", () => {
    // Read between the file being made and the order being written, it is there already —
    // unlisted, so sorted by its name.
    const p = project([item("Aardvark.md"), item("m.md"), item("z.md")]);
    expect(orderWith(p, "Aardvark.md", "")).toEqual(["m.md", "z.md", "Aardvark.md"]);
  });
});

describe("a note the Binder has not re-read yet", () => {
  it("is given a row at the end of its part, as a document of that part", () => {
    const rows = binderWith(book(), "The Salt Road/part one/Untitled.md");
    expect(rows.map((i) => i.rel)).toEqual([
      "part one",
      "part one/01 Arrival.md",
      "part one/02 The road.md",
      "part one/Untitled.md",
      "part two",
      "part two/03 Salt.md",
    ]);
    expect(rows[3]).toMatchObject({ name: "Untitled", kind: "note", depth: 1, include: true });
    // At the top of the Project it is last of all, and a folder is a part.
    expect(binderWith(book(), "The Salt Road/New folder").at(-1)).toMatchObject({
      rel: "New folder",
      kind: "folder",
      depth: 0,
    });
  });

  it("is not invented where the Binder would not show it", () => {
    const p = { ...book(), bible: "The Salt Road/bible" };
    // Already a row; in another Project or none; in the story bible; in a part not yet known.
    for (const path of [
      "The Salt Road/part one/01 Arrival.md",
      "Thesis/Untitled.md",
      "Untitled.md",
      "The Salt Road/bible/character/Untitled.md",
      "The Salt Road/part nine/Untitled.md",
    ]) {
      expect(binderWith(p, path)).toBe(p.binder);
    }
  });
});

describe("a rename, as the manifest has to follow it", () => {
  it("keeps a document's place and keeps it out of the compile if it was out", () => {
    const plan = renamePlan(book(), "part one/02 The road.md", "part one/02 East.md");
    expect(plan?.order).toEqual([
      "part one",
      "part one/01 Arrival.md",
      "part one/02 East.md",
      "part two",
      "part two/03 Salt.md",
    ]);
    expect(plan?.excluded).toEqual([
      { from: "part one/02 The road.md", to: "part one/02 East.md" },
    ]);
  });

  it("carries everything under a renamed part, and only the part's own line when it is out", () => {
    const out = project([
      item("part one", { include: false }),
      // Out because the part is: the manifest has no line for these to move.
      item("part one/01.md", { include: false }),
      item("part one/02.md", { include: false }),
      item("part two"),
    ]);
    const plan = renamePlan(out, "part one", "act one");
    expect(plan?.order).toEqual(["act one", "act one/01.md", "act one/02.md", "part two"]);
    expect(plan?.excluded).toEqual([{ from: "part one", to: "act one" }]);
  });

  it("has nothing to say about what is not in the Binder", () => {
    expect(renamePlan(book(), "bible/character/Mara.md", "bible/character/Mara K.md")).toBeNull();
    expect(renamePlan(book(), "part two", "part two")).toBeNull();
  });
});

describe("dragging in the Binder", () => {
  it("reorders inside a part without touching the disk", () => {
    const plan = dropPlan(book(), "part one/02 The road.md", "part one/01 Arrival.md", true);
    expect(plan?.move).toBeNull();
    expect(plan?.order).toEqual([
      "part one",
      "part one/02 The road.md",
      "part one/01 Arrival.md",
      "part two",
      "part two/03 Salt.md",
    ]);
  });

  it("moves the file when the document changes part", () => {
    const plan = dropPlan(book(), "part two/03 Salt.md", "part one/01 Arrival.md", false);
    expect(plan?.move).toEqual({
      from: "The Salt Road/part two/03 Salt.md",
      to: "The Salt Road/part one/03 Salt.md",
    });
    expect(plan?.order).toEqual([
      "part one",
      "part one/01 Arrival.md",
      "part one/03 Salt.md",
      "part one/02 The road.md",
      "part two",
    ]);
  });

  it("carries a part's documents with it and refuses to put one inside itself", () => {
    const plan = dropPlan(book(), "part two", "part one", true);
    expect(plan?.order).toEqual([
      "part two",
      "part one",
      "part one/01 Arrival.md",
      "part one/02 The road.md",
    ]);
    // The children follow on disk, so they are not listed again — reconciliation finds them.
    expect(dropPlan(book(), "part one", "part one/01 Arrival.md", true)).toBeNull();
    expect(dropPlan(book(), "part one", "part one", true)).toBeNull();
  });

  it("nests a document at the end of the part it is dropped on", () => {
    const plan = nestPlan(book(), "part two/03 Salt.md", "part one");
    expect(plan?.move).toEqual({
      from: "The Salt Road/part two/03 Salt.md",
      to: "The Salt Road/part one/03 Salt.md",
    });
    expect(plan?.order).toEqual([
      "part one",
      "part one/01 Arrival.md",
      "part one/02 The road.md",
      "part one/03 Salt.md",
      "part two",
    ]);
    // Already there, or into itself: nothing to do.
    expect(nestPlan(book(), "part one/01 Arrival.md", "part one")).toBeNull();
    expect(nestPlan(book(), "part one", "part one")).toBeNull();
  });

  it("refuses a move that would collide with a document already in that part", () => {
    const clash = project([
      item("part one"),
      item("part one/01 Arrival.md"),
      item("part two"),
      item("part two/01 Arrival.md"),
    ]);
    expect(nestPlan(clash, "part two/01 Arrival.md", "part one")).toBeNull();
  });
});

describe("splitting a document", () => {
  it("names the new one after its first heading", () => {
    expect(titleOf("## The road\n\nThree days east.\n")).toBe("The road");
    expect(titleOf("Three days east, and the water ran out on the second.\n")).toBe(
      "Three days east, and the water",
    );
    expect(titleOf("\n\n")).toBe("Untitled");
    // A heading that would make an unusable file name is made usable.
    expect(titleOf("# 03/04: the crossing")).toBe("03-04- the crossing");
  });
});

describe("colourScale", () => {
  const STATUSES = ["drafting", "revised", "final", "outline", "cut", "notes"];

  it("gives no two values the same colour while the palette lasts", () => {
    const scale = colourScale(STATUSES);
    expect(new Set(scale.values()).size).toBe(STATUSES.length);
  });

  it("is the same map however the values arrive", () => {
    const forwards = colourScale(STATUSES);
    const backwards = colourScale([...STATUSES].reverse());
    expect([...forwards]).toEqual([...backwards]);
  });

  it("ignores blanks and whitespace rather than spending a colour on them", () => {
    const scale = colourScale(["drafting", "  ", "", " drafting "]);
    expect(scale.size).toBe(1);
    expect(scale.get("drafting")).toBe(cardColour("drafting"));
  });

  it("keeps the colour a word chooses for itself when nothing else wants it", () => {
    expect(colourScale(["drafting"]).get("drafting")).toBe(cardColour("drafting"));
  });

  it("shares again only once every colour is spoken for", () => {
    const many = Array.from({ length: CARD_COLOURS.length + 3 }, (_, i) => `status ${i}`);
    const scale = colourScale(many);
    expect(scale.size).toBe(many.length);
    expect(new Set(scale.values()).size).toBe(CARD_COLOURS.length);
  });

  it("has a palette of distinct colours", () => {
    expect(new Set(CARD_COLOURS).size).toBe(CARD_COLOURS.length);
    expect(CARD_COLOURS.length).toBeGreaterThanOrEqual(12);
  });
});

describe("binderShows", () => {
  it("is true for a row the Binder has and for one it would draw, false for anything else", () => {
    const p = { ...book(), bible: "The Salt Road/bible" };
    expect(binderShows(p, "The Salt Road/part one/01 Arrival.md")).toBe(true);
    expect(binderShows(p, "The Salt Road/part one/Untitled.md")).toBe(true);
    // Outside the book, and in its story bible: the Folio tree's to name, not the Binder's.
    expect(binderShows(p, "Inbox.md")).toBe(false);
    expect(binderShows(p, "The Salt Road/bible/character/Mara.md")).toBe(false);
  });
});
