# WP-5.13 — One answer: features that disagreed, made to agree
**Stage:** 5 (and 2, 3, 7) · **Depends on:** 2.1, 3.4, 3.7, 5.9, 5.11, 7.3, 7.6 · **ADRs:** 004, 011 · **Sessions:** 1

## Why
A feature-overlap audit (`docs/audits/2026-12-16-feature-overlap.md`, 2026-12-16) found places
where two features answer the same question differently. These are the ones that need no
decision from Bryce: each has one right answer and the fix is to give it everywhere. The
finding's letter in the audit is in brackets.

## What changes
1. **One word count [H1].** The status bar, Statistics and Goals count words by the editor's
   rule (`src/lib/wordcount.ts`: letters and digits, CJK one each; front matter, code and
   HTML comments out). The index — and so the Binder, the Corkboard's part totals, the
   Project goal, a View's *Words* and the graph's hover card — counted whitespace-separated
   tokens per line, so `-`, `#`, `>` and table pipes were words. The index now counts by the
   same rule, in Rust, with **one table of cases that both the TypeScript and the Rust tests
   read**, so the two cannot drift. Words are recounted when the index is next rebuilt; the
   index's schema version is raised so that happens once, at the next open.
2. **A property is edited in one place [H2].** In the Context panel, Properties no longer
   lists the keys another section on screen is already editing (the Project section's
   `synopsis`, `status`, `label`, `threads`; Goals' `target_words`, `deadline`). Its fields
   follow the note: a value changed elsewhere shows at once, and leaving a field you did not
   change writes nothing. The Corkboard saves the open note before it writes that note's
   card, as Threads and Views already do.
3. **The graph knows a Project [H3, the part that needs no decision].** A Note's cluster is
   the first Bounding that holds it, exactly as before: **Boundings come first** (Bryce,
   2026-12-16 — they keep kinds of work apart, and the graph is where that shows). Only a
   Note that is in no Bounding and is inside a Project is drawn as that Project's territory,
   named by the Project's title and marked *Project* in the key; a Note in neither is loose,
   as before. A novel's chapters stop being drawn as "in no Bounding". A Project never
   overrides a Bounding. Its colour is one of the Bounding palette's that no Bounding is
   using, while there is one. What Tags are *for* is not touched here.
4. **A story-bible Type goes to the story bible [M4].** *New Character Note* (and Place,
   Faction, Item — any Type whose Template the bible seeded) from the palette makes the Note
   in the bible folder of the Project you are in, or of the Project the open note belongs to,
   when that Project has one; otherwise beside the open note, as now.
5. **A View's new row keeps what you typed [M3, the part that is a bug].** Clicking away from
   the new-row field with a name in it makes the row, as the shared name field does
   everywhere else (it now is that field).
6. **The book's goal beside the chapter's [M1].** The Goals section of a document in a
   Project with a target shows the Project's progress under the note's own.
7. **Two answers, each labelled [M5].** In the Context panel, the Project section's list says
   it is the story bible reading the manuscript (names and aliases, exact case), and
   Backlinks' unlinked mentions says it is any note naming this one. The matching rules do
   not change.

Found while building, and fixed because each was the same fault in another place:
- **A third word counter.** History's words per Snapshot (`snapshots.rs::word_count`) had a
  rule of its own; it now calls the index's. The mock had two more, now the editor's.
- **The YAML view** in Properties had the stale-value fault too, with the whole front matter
  at stake rather than one key. It follows the note like the fields.
- **Goals' Target field** wrote the front matter back on every blur; it now writes only a
  changed target, which also stops it deleting a `target_words` it could not read.
- **The editor's own count of a mixed task list** (`- [ ] one` beside `- plain`, held Raw)
  counted the `x` of `[x]` and a numbered item's `1`; `wordcount.ts` now leaves them out.
- **A note with inline maths could not be parsed** until something had been serialised
  (`mdast.ts`: the serialiser's extensions were read before its plugins had attached). Found
  because the mock now parses notes to count them. Fixed by freezing the processor.

**Dependencies:** none added.

## Acceptance criteria
- [x] The shared cases pass in both `wordcount.test.ts` and the Rust index tests, including a
      list, a heading, a quote, a table, a code fence, an HTML comment, front matter and CJK
      (`src/lib/wordcount.cases.json`, read by `wordcount.test.ts` and by
      `index::words::tests::counts_every_shared_case_as_the_editor_does`).
- [x] For a note with all of those, the status bar and the Binder show the same number (e2e
      against the mock, which mirrors the rule — `e2e/one-answer.spec.ts`).
- [x] A Project document's Context panel shows `status` once; changing it in the Project
      section and then clicking into and out of a Properties field leaves it changed.
- [x] The graph's clusters name the Project for its Notes that are in no Bounding, and a
      Bounding comes first (Rust tests on `graph.rs`).
- [x] *New Character Note* inside a Project with a story bible lands in `bible/` and is
      counted by Appearances (e2e).
- [x] A name typed into a View's new row and clicked away from makes the row (e2e).
- [x] `pnpm check` green; `pnpm e2e` green.

## Where the two word counts can still differ
The editor counts a parsed tree and the index reads lines, so they agree on every case in the
table and on everything writers ordinarily type, and can part on markdown at its edges. Each
of these was found by running both counters over the repository's own documents, the test
corpus and some 120 adversarial snippets (185 texts; 2 differed at the end):
- **Markdown inside a raw HTML block** (`<div>` … `</div>`): the editor counts the text as
  written, the index reads it as markdown, so `**` or a link's address inside one can differ.
- **`<!--` that is never closed**, mid-line: the index leaves out what follows until a blank
  line; the editor counts it.
- **An escaped brace after a highlight** (`==word==\{blue}`): the editor still reads the
  colour, the index counts `blue`.
- **A numbered line straight after a lazy continuation of a quote** (`> a` / `b 2. c` /
  `3. d`): the editor starts a list at `3.`, the index counts the `3`.
- **Indented code and lists at depth**: which list an indented line belongs to is
  approximated by its column, and a link or footnote definition written inside a quote or a
  list item is not found.
- **A callout whose title line is itself a heading or a list**: the editor counts none of
  it, the index counts the title.
- **A tag pressed against emphasis or code** (`*x*#tag/sub`): the same count unless the tag
  has a `/` or `_` in it.
- **Lone carriage returns** as line endings, and a link definition spread over several lines.
- **Typing not yet saved**: the status bar counts the document in the editor and the index
  the file, so they meet at the next save.

## Left for Bryce (not built here)
- ~~Whether Boundings stay~~ **Decided 2026-12-16: they stay, unchanged.** A Bounding is a
  thematic category of a note — above Tags, a characterisation of the whole note — that any
  note may be given and none is put into by where it lives. Nothing in this work package
  changes them; in the graph a Bounding outranks a Project (item 3).
- Whether **Label** goes, with the Corkboard coloured by Type instead [M6].
- Whether the Binder becomes a section of the Browser on the Page too [M2] — it does on the
  Desk (WP-5.12).
- Name-first for ⌘N and Templates [M3]: today a new note is `Untitled` and names itself from
  its `#` title (WP-3.12), which was asked for; changing it is his call.

## As built (2026-12-16)
As above, with the parts that had to wait for the Desk done there: Type in place of Label, and
the Outliner as the one table of a Project's documents. Two faults found while joining them,
both in 0.6.1: text half typed in the Context panel could be saved into the next note opened
(fields are now keyed by the note), and editing one property re-emitted the whole front matter
(it is now patched line by line, `patchYaml`). Nothing about Boundings changed, by Bryce's
instruction, except that every note is offered them again.
