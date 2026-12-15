import { describe, expect, it } from "vitest";
import type { PmNode } from "@/lib/markdown";
import { ideasIn, noteFor, orderWith } from "./toNotes";

const p = (...content: PmNode[]): PmNode => ({ type: "paragraph", content });
const t = (text: string): PmNode => ({ type: "text", text });
const item = (...content: PmNode[]): PmNode => ({ type: "listItem", content });
const list = (...content: PmNode[]): PmNode => ({ type: "bulletList", content });

describe("ideasIn", () => {
  it("takes each item as a title", () => {
    const ideas = ideasIn(list(item(p(t("The ferry"))), item(p(t("  A debt   called in ")))));
    expect(ideas.map((i) => i.title)).toEqual(["The ferry", "A debt called in"]);
    expect(ideas.map((i) => i.index)).toEqual([0, 1]);
  });

  it("makes a synopsis of whatever is indented under an item", () => {
    const [idea] = ideasIn(
      list(
        item(
          p(t("The ferry")),
          list(
            item(p(t("Mara pays twice"))),
            item(p(t("the river is up")), list(item(p(t("why?"))))),
          ),
        ),
      ),
    );
    expect(idea?.synopsis).toBe("Mara pays twice; the river is up; why?");
  });

  it("reads through bold and other marks, and skips an item with nothing in it", () => {
    const bold: PmNode = { type: "text", text: "bold", marks: [{ type: "bold" }] };
    const ideas = ideasIn(list(item(p(t("A "), bold, t(" idea"))), item(p()), item(p(t("  ")))));
    expect(ideas.map((i) => i.title)).toEqual(["A bold idea"]);
  });

  it("leaves an item that is already a link alone, so doing it twice makes nothing twice", () => {
    const link: PmNode = { type: "wikiLink", attrs: { target: "The ferry" } };
    const ideas = ideasIn(list(item(p(link)), item(p(t("New one")))));
    expect(ideas).toEqual([{ index: 1, title: "New one", synopsis: "" }]);
  });
});

describe("noteFor", () => {
  it("starts a note with its title, and its synopsis when it has one", () => {
    expect(noteFor({ index: 0, title: "The ferry", synopsis: "" })).toBe("# The ferry\n");
    expect(noteFor({ index: 0, title: "The ferry", synopsis: "Mara pays twice" })).toBe(
      "---\nsynopsis: Mara pays twice\n---\n\n# The ferry\n",
    );
  });

  it("quotes a synopsis that YAML would otherwise misread", () => {
    const text = noteFor({ index: 0, title: "X", synopsis: "why: because" });
    expect(text).toContain('synopsis: "why: because"');
  });
});

describe("orderWith", () => {
  const binder = ["one", "one/01.md", "one/ideas.md", "two", "two/02.md"];
  it("puts the new documents straight after the note they came from", () => {
    expect(orderWith(binder, "one/ideas.md", ["one/a.md", "one/b.md"])).toEqual([
      "one",
      "one/01.md",
      "one/ideas.md",
      "one/a.md",
      "one/b.md",
      "two",
      "two/02.md",
    ]);
  });

  it("puts them at the end when that note is not one of the documents", () => {
    expect(orderWith(binder, null, ["a.md"]).at(-1)).toBe("a.md");
    expect(orderWith(binder, "elsewhere.md", ["a.md"]).at(-1)).toBe("a.md");
  });
});
