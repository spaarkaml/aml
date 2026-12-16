import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { useEditorStore } from "@/features/editor/store";
import type { PmDoc } from "@/lib/markdown";
import { type Field, patchYaml } from "./frontmatter";

const applyYaml = vi.fn();
const currentYaml = () => {
  const first = useEditorStore.getState().doc?.content[0];
  return first?.type === "frontMatter" ? String(first.attrs?.yaml ?? "") : "";
};
vi.mock("./edit", () => ({
  applyYaml: (yaml: string) => applyYaml(yaml),
  applyFields: (next: Field[]) => applyYaml(patchYaml(currentYaml(), next)),
  currentYaml: () => currentYaml(),
}));

const { PropertiesPanel } = await import("./PropertiesPanel");

function doc(yaml: string): PmDoc {
  return {
    type: "doc",
    content: [{ type: "frontMatter", attrs: { yaml } }, { type: "paragraph" }],
  };
}

/** The note as it is after something else — another section, a card, undo — changed it. */
function noteBecomes(yaml: string) {
  act(() => useEditorStore.setState({ doc: doc(yaml) }));
}

const box = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

beforeEach(() => {
  applyYaml.mockClear();
  useEditorStore.setState({ path: "Book/one.md", doc: doc("status: drafting\npov: Mara") });
});

describe("the Properties panel (WP-5.13)", () => {
  it("shows a value that was changed somewhere else", () => {
    render(<PropertiesPanel />);
    expect(box("status").value).toBe("drafting");
    noteBecomes("status: revised\npov: Mara");
    expect(box("status").value).toBe("revised");
  });

  it("writes nothing when a field is left as it was found", () => {
    render(<PropertiesPanel />);
    noteBecomes("status: revised\npov: Mara");
    // Clicking in and out used to put `drafting` back: the box still held it.
    fireEvent.focus(box("status"));
    fireEvent.blur(box("status"));
    expect(applyYaml).not.toHaveBeenCalled();
  });

  it("writes what was typed, once, when the field is left", () => {
    render(<PropertiesPanel />);
    fireEvent.change(box("status"), { target: { value: "final" } });
    expect(applyYaml).not.toHaveBeenCalled();
    fireEvent.blur(box("status"));
    expect(applyYaml).toHaveBeenCalledTimes(1);
    expect(applyYaml).toHaveBeenCalledWith("status: final\npov: Mara");
    // Typed and then put back as it was is not a change either.
    applyYaml.mockClear();
    fireEvent.change(box("pov"), { target: { value: "Tom" } });
    fireEvent.change(box("pov"), { target: { value: "Mara" } });
    fireEvent.blur(box("pov"));
    expect(applyYaml).not.toHaveBeenCalled();
  });

  it("never carries something half typed into another note", () => {
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId("properties-raw"));
    const yaml = () => screen.getByRole("textbox", { name: "Front matter YAML" });
    fireEvent.change(yaml(), { target: { value: "status: half ty" } });
    act(() => useEditorStore.setState({ path: "Book/two.md", doc: doc("status: done") }));
    expect((yaml() as HTMLTextAreaElement).value).toBe("status: done");
    fireEvent.blur(yaml());
    expect(applyYaml).not.toHaveBeenCalled();
  });

  it("leaves out the keys another section is editing, and the YAML view still has them", () => {
    render(<PropertiesPanel owned={() => ["status"]} />);
    expect(screen.queryByRole("textbox", { name: "status" })).toBeNull();
    expect(box("pov").value).toBe("Mara");

    fireEvent.click(screen.getByTestId("properties-raw"));
    const yaml = screen.getByRole("textbox", { name: "Front matter YAML" }) as HTMLTextAreaElement;
    expect(yaml.value).toBe("status: drafting\npov: Mara");
    // The YAML view follows the note too, and leaving it untouched writes nothing.
    noteBecomes("status: revised\npov: Mara");
    expect(yaml.value).toBe("status: revised\npov: Mara");
    fireEvent.blur(yaml);
    expect(applyYaml).not.toHaveBeenCalled();
  });
});
