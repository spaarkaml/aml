import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { InlineField } from "./InlineField";

/** Commits are handed over a tick later, so that they can be taken one at a time. */
const settle = () => act(async () => undefined);

function field(): HTMLInputElement {
  return screen.getByTestId("field") as HTMLInputElement;
}

function type(text: string) {
  fireEvent.change(field(), { target: { value: text } });
}

describe("the inline name field", () => {
  it("arrives focused with what it was given selected, under its accessible name", () => {
    render(
      <InlineField
        initial="Arrival"
        label="Rename Arrival"
        testId="field"
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(field()).toHaveFocus();
    expect(field()).toHaveAccessibleName("Rename Arrival");
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, "Arrival".length]);
  });

  it("commits the trimmed name on Enter, once", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(<InlineField label="Name" testId="field" onCommit={onCommit} onCancel={onCancel} />);
    type("  The well ");
    fireEvent.keyDown(field(), { key: "Enter" });
    // Taken away by its caller it is blurred on the way out, which is not a second commit.
    fireEvent.blur(field());
    await settle();
    expect(onCommit.mock.calls).toEqual([["The well"]]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("abandons on Escape, and keeps Escape to itself", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const outside = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands in for a screen with an Escape of its own
      <div onKeyDown={outside}>
        <InlineField label="Name" testId="field" onCommit={onCommit} onCancel={onCancel} />
      </div>,
    );
    type("half a name");
    fireEvent.keyDown(field(), { key: "Escape" });
    fireEvent.blur(field());
    await settle();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(outside).not.toHaveBeenCalled();
  });

  it("commits a name when it is left, and abandons an empty one", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const { unmount } = render(
      <InlineField label="Name" testId="field" onCommit={onCommit} onCancel={onCancel} />,
    );
    type("Salt");
    fireEvent.blur(field());
    await settle();
    expect(onCommit.mock.calls).toEqual([["Salt"]]);
    expect(onCancel).not.toHaveBeenCalled();
    unmount();

    render(<InlineField label="Name" testId="field" onCommit={onCommit} onCancel={onCancel} />);
    type("   ");
    fireEvent.blur(field());
    await settle();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("treats an empty Enter as abandoning", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(<InlineField label="Name" testId="field" onCommit={onCommit} onCancel={onCancel} />);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter alone while an input method is composing", async () => {
    const onCommit = vi.fn();
    render(<InlineField label="Name" testId="field" onCommit={onCommit} onCancel={vi.fn()} />);
    type("にほん");
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    await settle();
    expect(onCommit).not.toHaveBeenCalled();
  });

  describe("kept open", () => {
    it("empties and keeps the caret after each name, and closes on an empty Enter", async () => {
      const onCommit = vi.fn();
      const onCancel = vi.fn();
      render(
        <InlineField
          keepOpen
          label="Name"
          testId="field"
          onCommit={onCommit}
          onCancel={onCancel}
        />,
      );
      for (const name of ["One", "Two", "Three"]) {
        type(name);
        fireEvent.keyDown(field(), { key: "Enter" });
        expect(field()).toHaveValue("");
        expect(field()).toHaveFocus();
      }
      await settle();
      expect(onCommit.mock.calls).toEqual([["One"], ["Two"], ["Three"]]);
      expect(onCancel).not.toHaveBeenCalled();

      fireEvent.keyDown(field(), { key: "Enter" });
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("hands names over one at a time, in the order they were typed", async () => {
      const done: string[] = [];
      let release: () => void = () => undefined;
      const onCommit = vi.fn(async (name: string) => {
        if (name === "One") await new Promise<void>((resolve) => (release = resolve));
        done.push(name);
      });
      render(
        <InlineField keepOpen label="Name" testId="field" onCommit={onCommit} onCancel={vi.fn()} />,
      );
      type("One");
      fireEvent.keyDown(field(), { key: "Enter" });
      type("Two");
      fireEvent.keyDown(field(), { key: "Enter" });
      await settle();
      // The second waits for the first: a name that makes a file has to see the one before.
      expect(onCommit.mock.calls).toEqual([["One"]]);
      release();
      await settle();
      expect(done).toEqual(["One", "Two"]);
    });

    it("keeps the last name when it is left, and then says it is finished", async () => {
      const onCommit = vi.fn();
      const onCancel = vi.fn();
      render(
        <InlineField
          keepOpen
          label="Name"
          testId="field"
          onCommit={onCommit}
          onCancel={onCancel}
        />,
      );
      type("Last");
      fireEvent.blur(field());
      await settle();
      expect(onCommit.mock.calls).toEqual([["Last"]]);
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });
});
