import { vi } from "vitest";
import { useLayoutStore } from "@/features/layout/store";
import { useTabsStore } from "@/features/tabs/store";
import { noteRef, threadRef } from "./selection";
import { useDeskStore } from "./store";
import { SELECT_LOAD_MS, watchDesk } from "./sync";

const transient = () => useTabsStore.getState().transient;
const tabs = () => useTabsStore.getState().current();

let stop: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  useTabsStore.setState({ byFolio: {}, folioRoot: null, back: [], forward: [], transient: null });
  useTabsStore.getState().setFolio("/folio");
  useTabsStore.getState().open("Inbox.md");
  useDeskStore.setState({ selection: [] });
  useLayoutStore.getState().setLayout("desk");
  stop = watchDesk();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("the Note the Desk has selected", () => {
  it("is given to the editor once the selection has rested on it, and is never a tab", () => {
    useDeskStore.getState().select(noteRef("Book/one.md"));
    vi.advanceTimersByTime(SELECT_LOAD_MS - 1);
    expect(transient()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(transient()).toBe("Book/one.md");
    expect(tabs().tabs).toEqual(["Inbox.md"]);
    expect(tabs().active).toBe("Inbox.md");
  });

  it("is not read at all when the selection only passes over it", () => {
    const set = vi.spyOn(useTabsStore.getState(), "setTransient");
    for (const name of ["one", "two", "three"]) {
      useDeskStore.getState().select(noteRef(`Book/${name}.md`));
      vi.advanceTimersByTime(SELECT_LOAD_MS / 2);
    }
    expect(transient()).toBeNull();
    vi.advanceTimersByTime(SELECT_LOAD_MS);
    expect(transient()).toBe("Book/three.md");
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("is let go at once when nothing, a Thread or several things are selected", () => {
    const rest = (refs: string[]) => {
      useDeskStore.getState().selectOnly(refs);
      vi.advanceTimersByTime(SELECT_LOAD_MS);
    };
    rest([noteRef("Book/one.md")]);
    expect(transient()).toBe("Book/one.md");

    useDeskStore.getState().clear();
    expect(transient()).toBeNull();

    rest([noteRef("Book/one.md")]);
    useDeskStore.getState().select(threadRef("Main"));
    expect(transient()).toBeNull();

    rest([noteRef("Book/one.md")]);
    useDeskStore.getState().toggle(noteRef("Book/two.md"));
    expect(transient()).toBeNull();
    // A Thread selected beside one Note is still several things: nothing is loaded.
    rest([noteRef("Book/one.md"), threadRef("Main")]);
    expect(transient()).toBeNull();
  });

  it("belongs to the Desk: the Page has the active tab, and the Desk has it again on return", () => {
    useDeskStore.getState().select(noteRef("Book/one.md"));
    vi.advanceTimersByTime(SELECT_LOAD_MS);
    expect(transient()).toBe("Book/one.md");

    useLayoutStore.getState().setLayout("page");
    expect(transient()).toBeNull();

    useLayoutStore.getState().setLayout("desk");
    vi.advanceTimersByTime(SELECT_LOAD_MS);
    expect(transient()).toBe("Book/one.md");
  });

  it("is nothing when the selected Note is the open one: the editor already has it", () => {
    useDeskStore.getState().select(noteRef("Inbox.md"));
    vi.advanceTimersByTime(SELECT_LOAD_MS);
    expect(transient()).toBeNull();
  });

  it("stops when it is told to", () => {
    stop();
    useDeskStore.getState().select(noteRef("Book/one.md"));
    vi.advanceTimersByTime(SELECT_LOAD_MS * 2);
    expect(transient()).toBeNull();
  });

  it("ends a Peek when what is selected stops being one Note, and when the Layout changes", () => {
    useDeskStore.getState().select(noteRef("Book/one.md"));
    useDeskStore.getState().setPeek(true);
    // From one Note to another is still a look at one Note.
    useDeskStore.getState().select(noteRef("Book/two.md"));
    expect(useDeskStore.getState().peek).toBe(true);
    useDeskStore.getState().toggle(noteRef("Book/one.md"));
    expect(useDeskStore.getState().peek).toBe(false);

    useDeskStore.getState().select(noteRef("Book/two.md"));
    useDeskStore.getState().setPeek(true);
    useDeskStore.getState().clear();
    expect(useDeskStore.getState().peek).toBe(false);

    useDeskStore.getState().select(noteRef("Book/two.md"));
    useDeskStore.getState().setPeek(true);
    useLayoutStore.getState().setLayout("page");
    expect(useDeskStore.getState().peek).toBe(false);
  });
});
