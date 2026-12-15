import { describe, expect, it } from "vitest";
import type { NoteType } from "@/ipc";
import {
  cellText,
  columnLabel,
  defaultColumns,
  isEditable,
  nameFor,
  newRowFor,
  nextSort,
  sortOf,
} from "./view";

const character: NoteType = {
  id: "character",
  name: "Character",
  colour: "#006078",
  icon: "",
  template: "character",
  fields: ["type", "aliases", "role", "wants"],
  notes: 3,
  custom: false,
};

describe("columnLabel", () => {
  it("names the built-in columns and reads a key as words", () => {
    expect(columnLabel("words")).toBe("Words");
    expect(columnLabel("target_words")).toBe("Target words");
    expect(columnLabel("first-seen")).toBe("First seen");
  });
});

describe("sorting", () => {
  it("reads a sort as a key and a direction, title when there is none", () => {
    expect(sortOf("")).toEqual({ key: "title", descending: false });
    expect(sortOf("-words")).toEqual({ key: "words", descending: true });
  });

  it("goes ascending, then descending, then ascending again on one header", () => {
    expect(nextSort("", "role")).toBe("role");
    expect(nextSort("role", "role")).toBe("-role");
    expect(nextSort("-role", "role")).toBe("role");
  });

  it("starts ascending on a different header, and title is the empty sort", () => {
    expect(nextSort("-role", "words")).toBe("words");
    expect(nextSort("role", "title")).toBe("");
    expect(nextSort("", "title")).toBe("-title");
    expect(nextSort("-title", "title")).toBe("");
  });
});

describe("cellText", () => {
  it("joins a list and leaves a single value alone", () => {
    expect(cellText("aliases", ["Annie", "Ms K"])).toBe("Annie, Ms K");
    expect(cellText("role", ["lead"])).toBe("lead");
    expect(cellText("role", [])).toBe("");
  });

  it("formats what the index answers", () => {
    expect(cellText("words", ["12345"])).toBe("12,345");
    expect(cellText("tags", ["thesis/ch3", "todo"])).toBe("#thesis/ch3 #todo");
    expect(cellText("modified", ["0"])).toBe("");
    expect(cellText("modified", [String(Date.UTC(2026, 9, 17, 12))])).toMatch(/2026/);
  });
});

describe("isEditable", () => {
  it("offers a single front-matter value and nothing else", () => {
    expect(isEditable("role", ["lead"])).toBe(true);
    expect(isEditable("role", [])).toBe(true);
    expect(isEditable("aliases", ["a", "b"])).toBe(false);
    expect(isEditable("words", ["3"])).toBe(false);
    expect(isEditable("tags", [])).toBe(false);
  });
});

describe("a new View", () => {
  it("starts a type's table with that type's own fields", () => {
    expect(defaultColumns("type:character", [character])).toEqual(["aliases", "role", "wants"]);
    expect(defaultColumns(' type:"character" ', [character])).toEqual(["aliases", "role", "wants"]);
  });

  it("starts anything else with the title alone", () => {
    expect(defaultColumns("type:character status:draft", [character])).toEqual([]);
    expect(defaultColumns("type:unknown", [character])).toEqual([]);
    expect(defaultColumns("", [character])).toEqual([]);
  });

  it("is named for what it asks", () => {
    expect(nameFor("type:character")).toBe("Character");
    expect(nameFor("tag:todo")).toBe("tag:todo");
    expect(nameFor("  ")).toBe("Untitled view");
  });
});

describe("newRowFor", () => {
  const folders = ["Book", "Book/bible", "Book/bible/character", "Thesis"];

  it("makes a note of the one Type a View asks for, at the top level by default", () => {
    expect(newRowFor("type:chapter", folders)).toEqual({ type: "chapter", dir: "" });
    expect(newRowFor("status:draft type:Chapter", folders)).toEqual({ type: "chapter", dir: "" });
  });

  it("puts it in the View's folder, and in that Type's own folder when there is one", () => {
    expect(newRowFor('type:character path:"Book/bible"', folders)).toEqual({
      type: "character",
      dir: "Book/bible/character",
    });
    expect(newRowFor('type:place path:"Book/bible"', folders)).toEqual({
      type: "place",
      dir: "Book/bible",
    });
    expect(newRowFor("type:chapter path:Thesis", folders)).toEqual({
      type: "chapter",
      dir: "Thesis",
    });
  });

  it("offers nothing when there is no one thing a new row could be", () => {
    expect(newRowFor("status:draft", folders)).toBeNull();
    expect(newRowFor("type:chapter OR type:scene", folders)).toBeNull();
    expect(newRowFor("type:chapter -type:scene", folders)).toBeNull();
    expect(newRowFor("type:chapter path:Meth", folders)).toBeNull();
  });
});
