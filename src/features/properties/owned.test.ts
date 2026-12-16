import { describe, expect, it } from "vitest";
import type { BinderItem, Project } from "@/ipc";
import { parseFields } from "./frontmatter";
import { shownElsewhere } from "./owned";

function note(rel: string): BinderItem {
  return {
    path: `Book/${rel}`,
    rel,
    name: rel.replace(/\.md$/, ""),
    kind: "note",
    depth: 0,
    include: true,
    words: 0,
    synopsis: "",
    label: "",
    noteType: "",
    status: "",
    threads: [],
  };
}

const book: Project = {
  path: "Book",
  name: "Book",
  title: "Book",
  target: null,
  deadline: null,
  binder: [note("one.md")],
  threads: [],
  bible: "Book/bible",
};

const none = parseFields("");

describe("the keys another section of the Context panel edits", () => {
  it("is only the target for a note in no Project", () => {
    expect(shownElsewhere(none, "Inbox.md", null)).toEqual(["target_words"]);
  });

  it("adds the card for a document in the Binder", () => {
    expect(shownElsewhere(none, "Book/one.md", { project: book })).toEqual([
      "synopsis",
      "status",
      "target_words",
    ]);
  });

  // Label is retired (WP-5.12): no section edits it, so Properties must show it, or a note
  // that has one would hold a key nobody could see.
  it("does not own a label, so a note that has one shows it in Properties", () => {
    const labelled = parseFields("label: Scene\nstatus: draft");
    expect(shownElsewhere(labelled, "Book/one.md", { project: book })).not.toContain("label");
  });

  it("adds threads only when the Project has threads to offer", () => {
    const threaded = { project: { ...book, threads: ["Main plot"] } };
    expect(shownElsewhere(none, "Book/one.md", threaded)).toContain("threads");
    expect(shownElsewhere(none, "Book/one.md", { project: book })).not.toContain("threads");
  });

  it("leaves a story-bible note's fields to Properties: the Project section has none for it", () => {
    expect(shownElsewhere(none, "Book/bible/character/Mara.md", { project: book })).toEqual([
      "target_words",
    ]);
  });

  it("gives Goals the date once there is a target", () => {
    const dated = parseFields("target_words: 2000\ndeadline: 2027-01-31");
    expect(shownElsewhere(dated, "Inbox.md", null)).toEqual(["target_words", "deadline"]);
    // A deadline with no target has no date box in Goals, so Properties keeps it.
    expect(shownElsewhere(parseFields("deadline: 2027-01-31"), "Inbox.md", null)).toEqual([
      "target_words",
    ]);
  });

  it("keeps a value Goals cannot read where it can be seen and mended", () => {
    expect(shownElsewhere(parseFields("target_words: lots"), "Inbox.md", null)).toEqual([]);
    const vague = parseFields("target_words: 2000\ndeadline: next Friday");
    expect(shownElsewhere(vague, "Inbox.md", null)).toEqual(["target_words"]);
  });
});
