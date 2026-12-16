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
3. **The graph knows a Project [H3, the part that needs no decision].** A Note is clustered by
   its Bounding, exactly as before; only a Note in **no** Bounding that is inside a Project is
   drawn as that Project's territory instead of as belonging nowhere. A novel's chapters stop being drawn as "in no Bounding". What Boundings and Tags
   are each *for* is a question for Bryce and is not touched here.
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

**Dependencies:** none added.

## Acceptance criteria
- [ ] The shared cases pass in both `wordcount.test.ts` and the Rust index tests, including a
      list, a heading, a quote, a table, a code fence, an HTML comment, front matter and CJK.
- [ ] For a note with all of those, the status bar and the Binder show the same number (e2e
      against the mock, which mirrors the rule).
- [ ] A Project document's Context panel shows `status` once; changing it in the Project
      section and then clicking into and out of a Properties field leaves it changed.
- [ ] The graph's clusters name the Project for its Notes (Rust test on `graph.rs`).
- [ ] *New Character Note* inside a Project with a story bible lands in `bible/` and is
      counted by Appearances (e2e).
- [ ] A name typed into a View's new row and clicked away from makes the row (e2e).
- [ ] `pnpm check` green; `pnpm e2e` green.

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
