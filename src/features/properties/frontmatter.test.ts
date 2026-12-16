import {
  coerce,
  display,
  parseFields,
  patchYaml,
  removeField,
  setField,
  toYaml,
} from "./frontmatter";

describe("front matter fields", () => {
  const yaml =
    "title: A note\ntype: chapter\ntarget_words: 4000\ndraft: true\ntags:\n  - alpha\n  - beta\ncreated: 2026-09-09";

  it("parses kinds", () => {
    const f = parseFields(yaml);
    expect(f.map((x) => [x.key, x.kind])).toEqual([
      ["title", "text"],
      ["type", "text"],
      ["target_words", "number"],
      ["draft", "boolean"],
      ["tags", "list"],
      ["created", "date"],
    ]);
    expect(display(f[4] as never)).toBe("alpha, beta");
    expect(display(f[5] as never)).toBe("2026-09-09");
  });

  it("round-trips through toYaml preserving order", () => {
    const f = parseFields(yaml);
    expect(parseFields(toYaml(f))).toEqual(f);
  });

  it("sets, adds and removes fields with coercion", () => {
    let f = parseFields(yaml);
    f = setField(f, "target_words", coerce("number", "5000"));
    f = setField(f, "status", "drafting");
    f = removeField(f, "draft");
    expect(toYaml(f)).toContain("target_words: 5000");
    expect(toYaml(f)).toContain("status: drafting");
    expect(toYaml(f)).not.toContain("draft:");
    expect(coerce("list", "a, b ,c")).toEqual(["a", "b", "c"]);
    expect(coerce("boolean", "false")).toBe(false);
    expect(coerce("text", "4000")).toBe(4000);
    expect(coerce("text", "true")).toBe(true);
    expect(coerce("text", "4000 words")).toBe("4000 words");
    // A number only when nothing typed would be lost by it.
    expect(coerce("text", "007")).toBe("007");
    expect(coerce("text", "1.50")).toBe("1.50");
  });

  it("handles empty and invalid yaml", () => {
    expect(parseFields("")).toEqual([]);
    expect(parseFields(": : :")).toEqual([]);
    expect(toYaml([])).toBe("");
  });
});

describe("an empty key", () => {
  it("is an empty text field, not the word null", () => {
    const [role] = parseFields("role:\nwants: x\n");
    expect(role).toMatchObject({ key: "role", kind: "text" });
    expect(role && display(role)).toBe("");
  });

  it("is written back as it was typed when another property changes", () => {
    const fields = parseFields("type: character\naliases: []\nrole:\nwants: x\n");
    expect(toYaml(fields)).toBe("type: character\naliases: []\nrole:\nwants: x");
  });

  it("is what a text field becomes when it is emptied", () => {
    expect(coerce("text", "  ")).toBeNull();
    expect(coerce("text", "lead")).toBe("lead");
  });
});

describe("changing one property", () => {
  const written = [
    "# kept by hand",
    "isbn: 0123456789",
    "version: 1.50",
    "threads: [A, 'B, c']",
    "nested:",
    "  a: 1   # why",
    "quote: 'yes'",
    "long: >-",
    "  one",
    "",
    "  two",
    "status: drafting # since May",
    "cast:",
    "- Mara",
    "- Tom",
    "pov: Mara",
  ].join("\n");
  const set = (yaml: string, key: string, value: unknown) =>
    patchYaml(yaml, setField(parseFields(yaml), key, value));

  it("leaves every other line exactly as it was written", () => {
    expect(set(written, "status", "revised")).toBe(
      written.replace("status: drafting", "status: revised"),
    );
    expect(set(written, "new", "x")).toBe(`${written}\nnew: x`);
    expect(patchYaml(written, parseFields(written))).toBe(written);
  });

  it("replaces and removes the whole of a value that runs over several lines", () => {
    expect(set(written, "long", "short")).toBe(
      written.replace("long: >-\n  one\n\n  two", "long: short"),
    );
    const gone = (key: string) => patchYaml(written, removeField(parseFields(written), key));
    expect(gone("long")).toBe(written.replace("long: >-\n  one\n\n  two\n", ""));
    expect(gone("cast")).toBe(written.replace("cast:\n- Mara\n- Tom\n", ""));
    expect(gone("nested")).toBe(written.replace("nested:\n  a: 1   # why\n", ""));
  });

  it("keeps a list written on one line on one line", () => {
    expect(set(written, "threads", ["A", "D"])).toContain("threads: [A, D]\n");
  });

  it("never loses what it cannot read", () => {
    // The same key twice, and a line that is not YAML: `parseFields` gives nothing at all.
    const broken = "title: One\ntitle: Two\nstatus: drafting\n: : :\npov: Mara";
    expect(parseFields(broken)).toEqual([]);
    expect(set(broken, "status", "revised")).toBe(broken.replace("drafting", "revised"));
    expect(set(broken, "label", "Scene")).toBe(`${broken}\nlabel: Scene`);
  });

  it("writes a line break so that the index reads it back from one line", () => {
    const long = `${"She reaches the flats at dusk. ".repeat(4)}\nThen it rains.`;
    const yaml = set("status: drafting", "synopsis", long);
    expect(yaml.split("\n")).toHaveLength(2);
    expect(parseFields(yaml).find((f) => f.key === "synopsis")?.value).toBe(long);
  });

  it("takes the block away when its last property goes", () => {
    expect(patchYaml("status: drafting", [])).toBe("");
  });
});
