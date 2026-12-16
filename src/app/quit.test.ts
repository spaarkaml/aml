import { vi } from "vitest";

const leaveFolio = vi.fn();
vi.mock("@/features/folio/store", () => ({ leaveFolio }));
vi.mock("@/features/editor/store", () => ({ useEditorStore: { getState: () => ({}) } }));

const { saveBeforeQuit, QUIT_WAIT_MS } = await import("./quit");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("saving before the window closes", () => {
  it("waits for the save", async () => {
    let saved = false;
    leaveFolio.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 200));
      saved = true;
    });
    const done = saveBeforeQuit();
    await vi.advanceTimersByTimeAsync(250);
    await done;
    expect(saved).toBe(true);
  });

  it("does not keep the app open for a disk that never answers, or one that fails", async () => {
    leaveFolio.mockImplementation(() => new Promise(() => undefined));
    const done = saveBeforeQuit();
    await vi.advanceTimersByTimeAsync(QUIT_WAIT_MS);
    await expect(done).resolves.toBeUndefined();
    leaveFolio.mockRejectedValue(new Error("gone"));
    await expect(saveBeforeQuit()).resolves.toBeUndefined();
  });
});
