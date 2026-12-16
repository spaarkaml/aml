import { describe, expect, it } from "vitest";
import { addIdea, emptyBoard, IDEA } from "@/features/diagram/model";
import { below, beside, centred, clear, GAP } from "./spots";

describe("where the next idea goes", () => {
  it("puts Return's idea under the last, and Tab's beside it", () => {
    const [d, id] = addIdea(emptyBoard(), "one", { x: 100, y: 100 });
    const one = d.nodes.find((n) => n.id === id);
    if (!one) throw new Error("no idea");
    expect(below(d, one)).toEqual({ x: one.x, y: one.y + one.h + GAP.below });
    expect(beside(d, one)).toEqual({ x: one.x + one.w + GAP.beside, y: one.y });
  });

  it("steps down past whatever is already there, and ends", () => {
    let d = emptyBoard();
    let first = "";
    [d, first] = addIdea(d, "a", { x: 0, y: 0 });
    const a = d.nodes.find((n) => n.id === first);
    if (!a) throw new Error("no idea");
    const spot = below(d, a);
    [d] = addIdea(d, "b", spot);
    const next = below(d, a);
    expect(next.y).toBeGreaterThan(spot.y);
    expect(clear(d, { x: 0, y: 0 }).y).toBeGreaterThan(0);
  });

  it("centres a card on a point", () => {
    expect(centred({ x: 200, y: 100 })).toEqual({
      x: Math.round(200 - IDEA.w / 2),
      y: Math.round(100 - IDEA.h / 2),
    });
  });
});
