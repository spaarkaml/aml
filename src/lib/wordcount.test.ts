import { markdownToDoc } from "@/lib/markdown";
import { countWords, countWordsInText } from "./wordcount";
import cases from "./wordcount.cases.json";

describe("countWordsInText", () => {
  it("counts plain and hyphenated words, contractions, numbers", () => {
    expect(countWordsInText("The well-known author's 3 books")).toBe(5);
    expect(countWordsInText("colour, organise; centre.")).toBe(3);
    expect(countWordsInText("")).toBe(0);
  });
  it("counts CJK characters individually", () => {
    expect(countWordsInText("日本語の段落")).toBe(6);
  });
});

describe("countWords on a document", () => {
  it("excludes front matter and code, includes headings and lists", () => {
    const doc = markdownToDoc(
      "---\ntitle: skip these\n---\n\n# Two words\n\n- one\n- two\n\n```\nnot counted\n```\n\n<!-- hidden note -->\n\nend\n",
    );
    expect(countWords(doc)).toBe(5);
  });
});

/**
 * The one table of cases (WP-5.13). The index counts the same notes in Rust, from the
 * markdown rather than from the parsed document, and `index::words` reads this very file — so
 * a case added here is a case both counters must agree on.
 */
describe("the shared word-count cases", () => {
  it("has the constructs the two counters could disagree about", () => {
    expect(cases.length).toBeGreaterThan(30);
  });
  it.each(cases)("$name", ({ markdown, words }) => {
    expect(countWords(markdownToDoc(markdown))).toBe(words);
  });
});
