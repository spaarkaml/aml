import type { PmNode } from "@/lib/markdown";

/**
 * Word count rules (Q19): exclude front matter, code blocks, HTML comments held as Raw;
 * include headings, lists, tables, quotes. Unicode-aware; CJK ideographs count one each.
 */
const WORD = /[\p{L}\p{N}]+(?:['’\-.][\p{L}\p{N}]+)*/gu;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

export function countWordsInText(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  const rest = text.replace(CJK, " ");
  const words = rest.match(WORD)?.length ?? 0;
  return words + cjk;
}

function isComment(n: PmNode): boolean {
  const md = typeof n.attrs?.markdown === "string" ? n.attrs.markdown : "";
  return md.trimStart().startsWith("<!--");
}

/**
 * A list that mixes tasks with plain items is held as Raw (`lib/markdown/pm.ts`), so its
 * markers arrive here as text. `1.` and the `x` of `[x]` are no more words there than in a
 * list the editor models, and the index (`src-tauri/src/index/words.rs`) does not count them.
 */
const LIST_LEAD = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
const LIST_LEADS = new RegExp(LIST_LEAD.source, "gm");

function rawText(markdown: string): string {
  return LIST_LEAD.test(markdown) ? markdown.replace(LIST_LEADS, "") : markdown;
}

/**
 * The index counts the same notes from their markdown, in Rust, and the two are held together
 * by `wordcount.cases.json`, which both test suites read (WP-5.13). A change to the rule here
 * needs its case there.
 */
export function countWords(node: PmNode): number {
  switch (node.type) {
    case "frontMatter":
    case "codeBlock":
      return 0;
    case "rawBlock":
      return isComment(node) ? 0 : countWordsInText(rawText(String(node.attrs?.markdown ?? "")));
    case "rawInline":
      return isComment(node) ? 0 : countWordsInText(String(node.attrs?.markdown ?? ""));
    case "text":
      return countWordsInText(node.text ?? "");
    case "wikiLink":
      return countWordsInText(String(node.attrs?.alias ?? node.attrs?.target ?? ""));
    case "tag":
      return 1;
    default:
      return (node.content ?? []).reduce((acc, c) => acc + countWords(c), 0);
  }
}

export function readingMinutes(words: number, wpm = 230): number {
  return Math.max(1, Math.round(words / wpm));
}
