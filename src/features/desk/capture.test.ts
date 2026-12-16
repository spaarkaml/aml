import { vi } from "vitest";

// Where an idea goes is pure; the act that makes one reaches for stores that need a Folio.
vi.mock("@/features/whiteboard/store", () => ({ useWhiteboardStore: { getState: () => ({}) } }));
vi.mock("@/features/folio/store", () => ({ useFolioStore: { getState: () => ({}) } }));

import { addIdea, emptyBoard } from "@/features/diagram/model";
import { below, beside } from "@/features/whiteboard/spots";
import { captureSpot, chooseWhiteboard, IDEAS, viewCentre } from "./capture";

const info = (name: string, mtime: number) => ({
  name,
  path: `Book/whiteboards/${name}.svg`,
  mtime,
});

describe("which Whiteboard a capture goes to", () => {
  it("is the one this device last showed, while it is there", () => {
    const list = [info("Plot", 10), info("Ideas", 5)];
    expect(chooseWhiteboard(list, "Book/whiteboards/Ideas.svg")).toEqual({
      open: "Book/whiteboards/Ideas.svg",
    });
  });

  it("is the newest when none was shown, or the one shown has since been deleted", () => {
    const list = [info("Ideas", 5), info("Plot", 10)];
    expect(chooseWhiteboard(list, undefined)).toEqual({ open: "Book/whiteboards/Plot.svg" });
    expect(chooseWhiteboard(list, "Book/whiteboards/Gone.svg")).toEqual({
      open: "Book/whiteboards/Plot.svg",
    });
  });

  it("is a new one called Ideas when there is none — including after the last was deleted", () => {
    expect(chooseWhiteboard([], undefined)).toEqual({ create: IDEAS });
    expect(chooseWhiteboard([], "Book/whiteboards/Ideas.svg")).toEqual({ create: "Ideas" });
  });
});

describe("where an idea is put", () => {
  const [d] = addIdea(emptyBoard(), "The first", { x: 40, y: 40 });
  const first = d.nodes[0];
  if (!first) throw new Error("no card");

  it("goes under the selected card for Return", () => {
    expect(captureSpot(d, first, false)).toEqual({ at: below(d, first) });
  });

  it("goes beside it, linked from it, when it is the next of a Tab", () => {
    // The store puts it beside the card and draws the link; all this says is from which.
    expect(captureSpot(d, first, true)).toEqual({ linkedFrom: first.id });
    expect(beside(d, first).x).toBeGreaterThan(first.x + first.w);
  });

  it("goes near the middle of the view when nothing is selected, clear of what is there", () => {
    const at = captureSpot(d, undefined, false, { x: 60, y: 60 }).at;
    expect(at).toBeDefined();
    const spot = at ?? { x: 0, y: 0 };
    // Not on top of the first idea, which is where the middle of the view is.
    const overlapping =
      spot.x < first.x + first.w &&
      first.x < spot.x + 168 &&
      spot.y < first.y + first.h &&
      first.y < spot.y + 40;
    expect(overlapping).toBe(false);
  });

  it("leaves the place to the store, which knows where the stage is looking, with no centre", () => {
    expect(captureSpot(d, undefined, false)).toEqual({});
    // A link with no card to be linked from is only an idea.
    expect(captureSpot(d, undefined, true)).toEqual({});
  });
});

describe("the middle of the view when no stage is showing it", () => {
  it("is what the camera last said", () => {
    expect(viewCentre(emptyBoard(), { scale: 2, x: -100, y: 50 }, { w: 800, h: 600 })).toEqual({
      x: 250,
      y: 125,
    });
  });

  it("is the middle of what is on the Whiteboard when it has never been looked at", () => {
    const [d] = addIdea(emptyBoard(), "x", { x: 0, y: 0 });
    const c = viewCentre(d, undefined);
    expect(c.x).toBeGreaterThan(0);
    expect(c.y).toBeGreaterThan(0);
  });
});
