import { useTabsStore } from "./store";

const s = () => useTabsStore.getState();

beforeEach(() => {
  useTabsStore.setState({
    folioRoot: "/f",
    byFolio: {},
    back: [],
    forward: [],
    transient: null,
    visits: 0,
  });
});

describe("tabs store", () => {
  it("opens tabs, activates, and de-duplicates", () => {
    s().open("a.md");
    s().open("b.md");
    s().open("a.md");
    expect(s().current().tabs).toEqual(["a.md", "b.md"]);
    expect(s().current().active).toBe("a.md");
  });

  it("closing the active tab activates its neighbour", () => {
    s().open("a.md");
    s().open("b.md");
    s().open("c.md");
    s().close("c.md");
    expect(s().current().active).toBe("b.md");
    s().close("a.md");
    expect(s().current().tabs).toEqual(["b.md"]);
    s().close("b.md");
    expect(s().current().active).toBeNull();
  });

  it("back and forward walk the visit history", () => {
    s().open("a.md");
    s().open("b.md");
    s().open("c.md");
    expect(s().back).toEqual(["a.md", "b.md"]);
    s().goBack();
    expect(s().current().active).toBe("b.md");
    expect(s().back).toEqual(["a.md"]);
    expect(s().forward).toEqual(["c.md"]);
    s().goBack();
    expect(s().current().active).toBe("a.md");
    s().goForward();
    expect(s().current().active).toBe("b.md");
    s().goForward();
    expect(s().current().active).toBe("c.md");
    expect(s().forward).toEqual([]);
    s().goForward();
    expect(s().current().active).toBe("c.md");
  });

  it("a new visit clears the forward stack", () => {
    s().open("a.md");
    s().open("b.md");
    s().goBack();
    s().open("z.md");
    expect(s().forward).toEqual([]);
    expect(s().back).toEqual(["a.md"]);
  });

  it("rename updates tabs, active and history, including children of a folder", () => {
    s().open("old/a.md");
    s().open("old/b.md");
    s().rename("old", "new");
    expect(s().current().tabs).toEqual(["new/a.md", "new/b.md"]);
    expect(s().current().active).toBe("new/b.md");
    expect(s().back).toEqual(["new/a.md"]);
  });

  it("keeps tabs per Folio", () => {
    s().open("a.md");
    s().setFolio("/g");
    expect(s().current().tabs).toEqual([]);
    s().setFolio("/f");
    expect(s().current().tabs).toEqual(["a.md"]);
  });
  it("holds a note without a tab, and lets go of it when a note is gone to (WP-5.12)", () => {
    s().open("a.md");
    s().setTransient("b.md");
    // Shown, and nothing else about the tabs has moved: no tab, no history, no recents.
    expect(s().transient).toBe("b.md");
    expect(s().current().tabs).toEqual(["a.md"]);
    expect(s().current().active).toBe("a.md");
    expect(s().current().recents).toEqual(["a.md"]);
    expect(s().back).toEqual([]);

    // The active tab's own note needs no slot.
    s().setTransient("a.md");
    expect(s().transient).toBeNull();

    // Going anywhere the ordinary way gives the editor back to the tabs.
    s().setTransient("b.md");
    s().open("c.md");
    expect(s().transient).toBeNull();
    s().setTransient("b.md");
    s().open("c.md");
    expect(s().transient).toBeNull();
    s().setTransient("b.md");
    s().showOverview();
    expect(s().transient).toBeNull();
  });

  it("the slot follows a rename and is emptied by a trash or another Folio", () => {
    s().open("a.md");
    s().setTransient("book/one.md");
    s().rename("book", "novel");
    expect(s().transient).toBe("novel/one.md");
    s().closeWithin("novel");
    expect(s().transient).toBeNull();
    s().setTransient("b.md");
    s().setFolio("/g");
    expect(s().transient).toBeNull();
  });

  it("counts every visit, even to the note already active, and nothing else", () => {
    s().open("a.md");
    s().open("b.md");
    const after = s().visits;
    expect(after).toBe(2);
    // The same note again is still somewhere that was gone to …
    s().open("b.md");
    expect(s().visits).toBe(after + 1);
    // … but a rename and a closed tab move the active path without anyone going anywhere.
    s().rename("b.md", "c.md");
    s().close("c.md");
    expect(s().current().active).toBe("a.md");
    expect(s().visits).toBe(after + 1);
    s().goBack();
    s().showOverview();
    expect(s().visits).toBeGreaterThan(after + 1);
  });
});
