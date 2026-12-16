import { vi } from "vitest";

// What reaches the disk, and in what order: a save after the Folio has changed is no save.
const calls: string[] = [];
const said =
  <T>(name: string, data: T) =>
  async () => {
    calls.push(name);
    return { status: "ok" as const, data };
  };
const folio = { root: "/b", name: "b", noteCount: 0 };
vi.mock("@/ipc", () => ({
  commands: {
    folioOpen: said("open", folio),
    folioCreate: said("create", folio),
    folioClose: said("close", null),
    folioTree: said("tree", []),
    folioRecent: async () => [],
    noteRead: said("read", { path: "a.md", text: "one\n", mtime: 1, size: 4 }),
    noteWrite: said("write", { path: "a.md", mtime: 2, size: 8 }),
  },
  events: {},
}));

const { beforeLeavingFolio, useFolioStore } = await import("./store");
const { useEditorStore } = await import("@/features/editor/store");
const { markdownToDoc } = await import("@/lib/markdown");

describe("leaving a Folio", () => {
  beforeEach(async () => {
    await useEditorStore.getState().open("a.md");
    useEditorStore.getState().changed(markdownToDoc("one two\n"));
    calls.length = 0;
  });

  it.each([
    ["open", () => useFolioStore.getState().openPath("/b")],
    ["create", () => useFolioStore.getState().createAt("/b")],
    ["close", () => useFolioStore.getState().close()],
  ])("writes the open note before %s, without waiting for the pause", async (name, leave) => {
    await leave();
    expect(calls.indexOf("write")).toBe(0);
    expect(calls.indexOf(name)).toBeGreaterThan(0);
  });

  it("goes on when something that saves itself cannot", async () => {
    const broken = () => Promise.reject(new Error("disk"));
    beforeLeavingFolio.push(broken);
    await useFolioStore.getState().openPath("/b");
    expect(calls).toContain("write");
    expect(calls).toContain("open");
    beforeLeavingFolio.splice(beforeLeavingFolio.indexOf(broken), 1);
  });
});
