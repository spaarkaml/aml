import { vi } from "vitest";
import type { Project } from "@/ipc";

// The lenses themselves are whole screens; what is tested here is the list.
vi.mock("@/features/project/Corkboard", () => ({ Corkboard: () => null }));
vi.mock("@/features/project/ThreadsScreen", () => ({ ThreadsScreen: () => null }));
vi.mock("@/features/project/AppearancesScreen", () => ({ AppearancesScreen: () => null }));
vi.mock("@/features/project/ColourBy", () => ({ ColourBy: () => null }));
vi.mock("@/features/project/Outliner", () => ({
  Outliner: () => null,
  OutlinerControls: () => null,
}));
vi.mock("./WhiteboardLens", () => ({ WhiteboardLens: () => null }));
vi.mock("./WhiteboardControls", () => ({ WhiteboardControls: () => null }));

import { LENSES, lensesFor, lensFor } from "./lenses";

const project = (bible: string | null): Project => ({
  path: "Book",
  name: "Book",
  title: "Book",
  target: null,
  deadline: null,
  binder: [],
  threads: [],
  bible,
});

describe("the Desk's lenses", () => {
  it("names each lens once", () => {
    const ids = LENSES.map((lens) => lens.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("offers Appearances only to a Project with a story bible", () => {
    expect(lensesFor(project(null)).map((lens) => lens.id)).toEqual([
      "whiteboard",
      "corkboard",
      "threads",
      "outliner",
    ]);
    expect(lensesFor(project("Book/bible")).map((lens) => lens.id)).toEqual([
      "whiteboard",
      "corkboard",
      "threads",
      "appearances",
      "outliner",
    ]);
  });

  it("has no lens for no Project", () => {
    expect(lensesFor(null)).toEqual([]);
    expect(lensFor(null, "corkboard")).toBeNull();
  });

  it("shows the lens last shown, and the first when this Project has not got it", () => {
    expect(lensFor(project("Book/bible"), "appearances")?.id).toBe("appearances");
    expect(lensFor(project(null), "appearances")?.id).toBe("whiteboard");
    expect(lensFor(project(null), "threads")?.id).toBe("threads");
    // A device that has never been on the Desk, or one that remembers a lens since removed.
    // — which is the Whiteboard: the first lens, and where capture lands.
    expect(lensFor(project(null), "")?.id).toBe("whiteboard");
    expect(lensFor(project(null), "dashboard")?.id).toBe("whiteboard");
    expect(lensFor(project(null), "corkboard")?.id).toBe("corkboard");
  });
});
