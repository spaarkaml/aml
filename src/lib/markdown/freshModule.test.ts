// A note with inline maths used to fail to parse until something had been serialised
// (WP-5.13): `nodeToMarkdown` reads the stringifier's extensions, which only exist once its
// plugins have attached. This file serialises nothing before it parses, in a module of its own.
import { markdownToDoc } from "@/lib/markdown";
import { countWords } from "@/lib/wordcount";

describe("a note with inline maths, parsed before anything has been saved", () => {
  it("parses and counts without a serialise having happened first", () => {
    const doc = markdownToDoc("Energy is $E = mc^2$ here.\n");
    expect(countWords(doc)).toBeGreaterThan(0);
  });

  it("still round-trips to the same markdown", async () => {
    const { canonicalise } = await import("@/lib/markdown");
    const source = "Energy is $E = mc^2$ here.\n";
    expect(canonicalise(source)).toBe(source);
  });
});
