import { describe, expect, it } from "vitest";
import {
  type AppearanceSource,
  foldAppearances,
  groupByType,
  headingFor,
  type ManuscriptColumn,
  summaryOf,
  weightOf,
} from "./appearances";

const columns: ManuscriptColumn[] = [
  { name: "part one", documents: ["B/one/01.md", "B/one/02.md"] },
  { name: "03 Salt", documents: ["B/03.md"] },
  { name: "part three", documents: ["B/three/04.md"] },
];

const anna: AppearanceSource = {
  path: "B/bible/character/Anna.md",
  title: "Anna",
  type: "character",
  documents: [
    { path: "B/one/01.md", count: 4 },
    { path: "B/one/02.md", count: 2 },
    { path: "B/03.md", count: 1 },
    { path: "B/elsewhere.md", count: 9 },
  ],
};
const tom: AppearanceSource = {
  path: "B/bible/character/Tom.md",
  title: "Tom",
  type: "character",
  documents: [{ path: "B/three/04.md", count: 3 }],
};
const flats: AppearanceSource = {
  path: "B/bible/place/Flats.md",
  title: "The Flats",
  type: "place",
  documents: [],
};

describe("foldAppearances", () => {
  it("sums a part's documents into its column and ignores documents in no column", () => {
    const [line] = foldAppearances([anna], columns);
    expect(line?.counts).toEqual([6, 1, 0]);
    expect(line?.present).toBe(2);
    expect(line?.total).toBe(7);
    expect(line?.lastSeen).toBe(1);
  });

  it("knows a note that appears nowhere", () => {
    const [line] = foldAppearances([flats], columns);
    expect(line?.counts).toEqual([0, 0, 0]);
    expect(line?.lastSeen).toBeNull();
  });
});

describe("groupByType", () => {
  it("leads with characters, then places, then anything else by name", () => {
    const theme: AppearanceSource = { ...flats, path: "B/bible/theme/Salt.md", type: "theme" };
    const groups = groupByType(foldAppearances([theme, flats, tom, anna], columns));
    expect(groups.map((g) => g.type)).toEqual(["character", "place", "theme"]);
  });

  it("puts the most-seen first within a Type", () => {
    const [cast] = groupByType(foldAppearances([tom, anna], columns));
    expect(cast?.lines.map((l) => l.title)).toEqual(["Anna", "Tom"]);
  });
});

describe("summaryOf", () => {
  const [a, t, f] = foldAppearances([anna, tom, flats], columns);
  it("says how much of the book and where they were last seen", () => {
    expect(a && summaryOf(a, columns)).toBe("in 2 of 3 · last seen in 03 Salt");
  });
  it("does not call the last column a last sighting", () => {
    expect(t && summaryOf(t, columns)).toBe("in 1 of 3 · to the end");
  });
  it("is plain about an absence, and about an empty manuscript", () => {
    expect(f && summaryOf(f, columns)).toBe("not in the manuscript yet");
    expect(f && summaryOf(f, [])).toBe("no documents yet");
  });
});

describe("weightOf", () => {
  it("is relative to the busiest cell in the row", () => {
    expect(weightOf(0, 9)).toBe(0);
    expect(weightOf(1, 9)).toBe(1);
    expect(weightOf(5, 9)).toBe(2);
    expect(weightOf(9, 9)).toBe(3);
    expect(weightOf(1, 1)).toBe(3);
  });
});

describe("headingFor", () => {
  it("names a Type's rows in the plural", () => {
    expect(headingFor("character")).toBe("Characters");
    expect(headingFor("place")).toBe("Places");
    expect(headingFor("faction")).toBe("Factions");
    expect(headingFor("ally")).toBe("Allies");
    expect(headingFor("witch")).toBe("Witches");
    expect(headingFor("")).toBe("Untyped");
  });
});
