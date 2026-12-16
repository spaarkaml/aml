import { vi } from "vitest";

const ipc = { noteRead: vi.fn(), noteWrite: vi.fn() };
vi.mock("@/ipc", () => ({ commands: ipc }));
vi.mock("@/features/folio/store", () => ({ describeFolioError: (e: { kind: string }) => e.kind }));

const { useEditorStore, SAVE_DEBOUNCE_MS } = await import("./store");
const { markdownToDoc } = await import("@/lib/markdown");

beforeEach(() => {
  vi.useFakeTimers();
  ipc.noteRead.mockReset();
  ipc.noteWrite.mockReset();
  useEditorStore.setState({
    path: null,
    doc: null,
    mtime: null,
    dirty: false,
    conflict: null,
  });
});
afterEach(() => vi.useRealTimers());

describe("editor store", () => {
  it("opens a note, counts words, saves after the debounce with the read mtime", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "# Hi\n\none two\n", mtime: 10, size: 1 },
    });
    ipc.noteWrite.mockResolvedValue({ status: "ok", data: { path: "a.md", mtime: 20, size: 1 } });
    expect(await useEditorStore.getState().open("a.md")).toBe(true);
    expect(useEditorStore.getState().words).toBe(3);
    useEditorStore.getState().changed(markdownToDoc("# Hi\n\none two three\n"));
    expect(useEditorStore.getState().dirty).toBe(true);
    expect(useEditorStore.getState().words).toBe(4);
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS + 10);
    expect(ipc.noteWrite).toHaveBeenCalledWith("a.md", "# Hi\n\none two three\n", 10);
    expect(useEditorStore.getState().dirty).toBe(false);
    expect(useEditorStore.getState().mtime).toBe(20);
  });

  it("coalesces rapid edits into one save", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "", mtime: 1, size: 0 },
    });
    ipc.noteWrite.mockResolvedValue({ status: "ok", data: { path: "a.md", mtime: 2, size: 1 } });
    await useEditorStore.getState().open("a.md");
    for (let i = 0; i < 5; i += 1) {
      useEditorStore.getState().changed(markdownToDoc(`v${i}\n`));
      await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS / 2);
    }
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
    expect(ipc.noteWrite).toHaveBeenCalledTimes(1);
    expect(ipc.noteWrite.mock.calls[0]?.[1]).toBe("v4\n");
  });

  it("flushes without waiting for the pause, and waits for a write already on its way", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "", mtime: 1, size: 0 },
    });
    await useEditorStore.getState().open("a.md");
    let land: (v: unknown) => void = () => undefined;
    ipc.noteWrite.mockImplementationOnce(() => new Promise((r) => (land = r)));
    ipc.noteWrite.mockResolvedValueOnce({
      status: "ok",
      data: { path: "a.md", mtime: 3, size: 1 },
    });
    useEditorStore.getState().changed(markdownToDoc("one\n"));
    void useEditorStore.getState().saveNow();
    useEditorStore.getState().changed(markdownToDoc("one two\n"));
    const flushed = useEditorStore.getState().flush();
    await vi.advanceTimersByTimeAsync(50);
    expect(ipc.noteWrite).toHaveBeenCalledTimes(1);
    land({ status: "ok", data: { path: "a.md", mtime: 2, size: 1 } });
    await vi.advanceTimersByTimeAsync(50);
    await flushed;
    // The second write names the mtime the first one left, so it is not refused.
    expect(ipc.noteWrite).toHaveBeenLastCalledWith("a.md", "one two\n", 2);
    expect(useEditorStore.getState().dirty).toBe(false);
  });

  it("records a conflict when the disk moved and stops autosaving until resolved", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "x\n", mtime: 1, size: 1 },
    });
    ipc.noteWrite.mockResolvedValue({
      status: "error",
      error: { kind: "conflict", detail: { disk_mtime: 99 } },
    });
    await useEditorStore.getState().open("a.md");
    useEditorStore.getState().changed(markdownToDoc("y\n"));
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS + 10);
    expect(useEditorStore.getState().conflict).toEqual({ diskMtime: 99 });
    useEditorStore.getState().changed(markdownToDoc("z\n"));
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS + 10);
    expect(ipc.noteWrite).toHaveBeenCalledTimes(1);
    ipc.noteWrite.mockResolvedValue({ status: "ok", data: { path: "a.md", mtime: 100, size: 1 } });
    expect(await useEditorStore.getState().overwriteDisk()).toBe(true);
    expect(ipc.noteWrite).toHaveBeenLastCalledWith("a.md", "z\n", null);
  });

  it("reloads a clean note from disk, and leaves a dirty one alone", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "x\n", mtime: 1, size: 1 },
    });
    await useEditorStore.getState().open("a.md");
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "from disk\n", mtime: 2, size: 1 },
    });
    useEditorStore.getState().noteChangedOnDisk("a.md");
    await vi.advanceTimersByTimeAsync(0);
    expect(useEditorStore.getState().mtime).toBe(2);
    // A dirty note is left as it is: our own save trips the watcher the same way a foreign
    // edit does, so a warning raised from this event fires on every pause in typing. What
    // the user typed stays, and nothing is re-read behind them.
    useEditorStore.getState().changed(markdownToDoc("typing\n"));
    ipc.noteRead.mockClear();
    useEditorStore.getState().noteChangedOnDisk("a.md");
    await vi.advanceTimersByTimeAsync(0);
    expect(ipc.noteRead).not.toHaveBeenCalled();
    expect(useEditorStore.getState().dirty).toBe(true);
    expect(useEditorStore.getState().conflict).toBeNull();

    useEditorStore.getState().noteChangedOnDisk("other.md");
    expect(useEditorStore.getState().path).toBe("a.md");
  });

  it("raises the conflict from the file itself when a save is refused", async () => {
    ipc.noteRead.mockResolvedValue({
      status: "ok",
      data: { path: "a.md", text: "x\n", mtime: 1, size: 1 },
    });
    await useEditorStore.getState().open("a.md");
    // Something else writes the note while we are typing. The watcher event alone does
    // nothing; the next save compares mtimes on disk and is refused, and that is the banner.
    useEditorStore.getState().changed(markdownToDoc("mine\n"));
    useEditorStore.getState().noteChangedOnDisk("a.md");
    expect(useEditorStore.getState().conflict).toBeNull();
    ipc.noteWrite.mockResolvedValue({
      status: "error",
      error: { kind: "conflict", detail: { disk_mtime: 42 } },
    });
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS + 10);
    expect(useEditorStore.getState().conflict).toEqual({ diskMtime: 42 });
  });
  /** A promise settled from outside it. */
  function deferred<T>() {
    const out = {} as { promise: Promise<T>; resolve: (value: T) => void };
    out.promise = new Promise<T>((resolve) => {
      out.resolve = resolve;
    });
    return out;
  }

  /** A read that answers only when the test lets it. */
  function slowRead(path: string, text: string, mtime: number) {
    const gate = deferred<void>();
    const result = gate.promise.then(() => ({
      status: "ok" as const,
      data: { path, text, mtime, size: text.length },
    }));
    return { result, finish: () => gate.resolve() };
  }

  it("the note asked for last is the one that arrives, whichever read is slower (WP-5.12)", async () => {
    // A selection moving across cards asks for the next note before the last has come.
    const first = slowRead("a.md", "first\n", 1);
    const second = slowRead("b.md", "second\n", 2);
    ipc.noteRead.mockReturnValueOnce(first.result).mockReturnValueOnce(second.result);
    const a = useEditorStore.getState().open("a.md");
    const b = useEditorStore.getState().open("b.md");
    second.finish();
    expect(await b).toBe(true);
    expect(useEditorStore.getState().path).toBe("b.md");
    // The slow one lands afterwards and changes nothing — and is not reported as missing.
    first.finish();
    expect(await a).toBe(true);
    expect(useEditorStore.getState().path).toBe("b.md");
    expect(useEditorStore.getState().mtime).toBe(2);
  });

  it("a note still being read is abandoned when the one already open is wanted after all", async () => {
    ipc.noteRead.mockResolvedValueOnce({
      status: "ok",
      data: { path: "a.md", text: "here\n", mtime: 1, size: 5 },
    });
    await useEditorStore.getState().open("a.md");
    const next = slowRead("b.md", "there\n", 2);
    ipc.noteRead.mockReturnValueOnce(next.result);
    const pending = useEditorStore.getState().open("b.md");
    useEditorStore.getState().stay();
    next.finish();
    await pending;
    expect(useEditorStore.getState().path).toBe("a.md");
  });

  it("saves what was typed before the next note replaces it", async () => {
    ipc.noteRead.mockResolvedValueOnce({
      status: "ok",
      data: { path: "a.md", text: "x\n", mtime: 1, size: 2 },
    });
    ipc.noteWrite.mockResolvedValue({ status: "ok", data: { path: "a.md", mtime: 5, size: 2 } });
    await useEditorStore.getState().open("a.md");
    useEditorStore.getState().changed(markdownToDoc("typed\n"));
    ipc.noteRead.mockResolvedValueOnce({
      status: "ok",
      data: { path: "b.md", text: "other\n", mtime: 9, size: 6 },
    });
    await useEditorStore.getState().open("b.md");
    expect(ipc.noteWrite).toHaveBeenCalledWith("a.md", "typed\n", 1);
    expect(ipc.noteWrite.mock.invocationCallOrder[0]).toBeLessThan(
      ipc.noteRead.mock.invocationCallOrder[1] ?? 0,
    );
    expect(useEditorStore.getState()).toMatchObject({ path: "b.md", dirty: false, mtime: 9 });
  });

  it("never has two writes of one note in flight: the second waits and carries the new mtime", async () => {
    ipc.noteRead.mockResolvedValueOnce({
      status: "ok",
      data: { path: "a.md", text: "x\n", mtime: 1, size: 2 },
    });
    await useEditorStore.getState().open("a.md");
    const write = deferred<unknown>();
    const land = () => write.resolve({ status: "ok", data: { path: "a.md", mtime: 2, size: 2 } });
    ipc.noteWrite.mockReturnValueOnce(write.promise);
    ipc.noteWrite.mockResolvedValueOnce({
      status: "ok",
      data: { path: "a.md", mtime: 3, size: 2 },
    });
    useEditorStore.getState().changed(markdownToDoc("one\n"));
    const first = useEditorStore.getState().saveNow();
    // More is typed, and something asks for a save, while the first is still on its way.
    useEditorStore.getState().changed(markdownToDoc("two\n"));
    const second = useEditorStore.getState().saveNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(ipc.noteWrite).toHaveBeenCalledTimes(1);
    land();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    // Expected mtime 1 a second time would have been refused as a conflict with ourselves.
    expect(ipc.noteWrite).toHaveBeenNthCalledWith(2, "a.md", "two\n", 2);
    expect(useEditorStore.getState()).toMatchObject({ dirty: false, mtime: 3, conflict: null });
  });
});
