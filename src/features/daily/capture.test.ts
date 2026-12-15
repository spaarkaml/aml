import { describe, expect, it } from "vitest";
import { appended } from "./capture";

describe("appended", () => {
  it("starts an empty note with the thought", () => {
    expect(appended("", "A ferry")).toBe("- A ferry\n");
    expect(appended("\n\n", "A ferry")).toBe("- A ferry\n");
  });

  it("leaves a blank line after prose, which a list needs before it", () => {
    expect(appended("# Tuesday\n\nSome prose.\n", "A ferry")).toBe(
      "# Tuesday\n\nSome prose.\n\n- A ferry\n",
    );
  });

  it("carries on a list that is already at the end", () => {
    expect(appended("# Tuesday\n\n- One\n", "Two")).toBe("# Tuesday\n\n- One\n- Two\n");
    expect(appended("- One\n\n\n", "Two")).toBe("- One\n- Two\n");
  });
});
