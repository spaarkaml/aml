# WP-5.10 — Plot threads
**Stage:** 5 · **Depends on:** 5.1, 5.2, 5.3 · **ADRs:** 004, 011, 013 · **Sessions:** 1–2

## Goal
See a book as its plot threads: the main plot, the romance, the mystery — each a lane running
left to right through the chapters, with a card wherever a document advances it. What the
Corkboard cannot show and this can is **absence**: the subplot that goes quiet for six
chapters, the thread that never reaches the last act.

## Scope
- **In:** a `threads:` property on a document; an ordered list of threads in the Project
  manifest; a **Threads** screen beside the Dashboard and the Corkboard; putting a document on
  a thread and taking it off; adding, renaming, reordering and removing threads; a count and
  a longest-gap figure per thread.
- **Out (explicitly):** reordering documents from this screen (the Corkboard and the Binder do
  that); a colour chosen per thread; lanes by any other property; beats that are not
  documents.

## Design

### Data
**On the document** — front matter, because it is a fact about the document (ADR-004):

```yaml
threads: [Main plot, Romance]
```

A flow list. A document may be on several threads, which is the point: where two threads
share a card is where the book's strands cross. `label` was the first candidate and is wrong
for this — it holds one value, and it is already the Corkboard's colour.

**In `project.aml.yaml`** — only what the files cannot say, which is the order of the lanes:

```yaml
threads:
  - "Main plot"
  - "Romance"
```

One per line, like the Binder. A thread exists the moment a document names it; the manifest
only says where its lane sits. Threads in use but not listed follow the listed ones in
alphabetical order, and a listed thread no document is on still shows, empty — you may have
named it before writing it. An older AML keeps the block verbatim (unknown top-level keys are
preserved), so nothing is lost by opening the Project there.

### Rust
- `front_matter::set_list(text, key, values) -> String` — writes `key: [a, b]`, quoting any
  item that needs it; an empty list removes the key. `extract` already reads flow lists.
- `Manifest.threads: Vec<String>`, parsed and written with the manifest's other blocks.
- `BinderItem.threads: Vec<String>` from the index (`props` key `threads`), alongside the
  card's other properties in `Index::cards_under`.
- `Project.threads: Vec<String>` — the manifest's order, then the unlisted ones in use.

### IPC (`commands/project.rs`)
- `project_threads_write(path, threads: Vec<String>) -> Project` — the lane order.
- `project_note_threads(path, note, threads: Vec<String>) -> Project` — one document's
  threads, through the same atomic, snapshot-taking write a card uses, with the same overlay
  of the just-written row onto the index's view.
- `project_thread_rename(path, from: String, to: String) -> Project` — renames a thread in
  the manifest and in every document under the Project that carries it; an empty `to` removes
  it from both. Each note is rewritten with the ordinary note write, so each gets a Snapshot.

### UI — the Threads screen
A third tab on the Project screen.

- **Columns** are the top level of the Binder in order: a part is one column holding its
  documents, and a document at the top level is a column of its own. The column header is the
  part's or document's name.
- **Lanes** are the threads, in manifest order, and a last lane **No thread** for documents on
  none — unassigned work should be visible, not hidden.
- **A cell** holds a card for each document in that column on that thread: its name and the
  first line of its synopsis. Clicking a card opens the document. An empty cell draws a faint
  rule, so a gap reads as a gap.
- **A lane's header** carries its name, *in 9 of 24 · longest gap 6*, and a menu: Rename,
  Move up, Move down, Remove. The figures count columns, not cards.
- **Dragging a card to another lane** moves it: it leaves the thread it was dragged from and
  joins the one it is dropped on. From *No thread* it only joins; onto *No thread* it only
  leaves.
- **A card's menu** lists every thread with a tick, for putting one document on two.
- **+ Thread** under the last lane adds one, named in place.
- **Empty states.** No documents: "Nothing in this Project yet". No threads: one line saying
  what a thread is, and *+ Thread*.

Lane colours come from `colourScale` over the lane order, so they are stable while the order
is and need no storage.

### Pure logic (`features/project/threads.ts`)
- `columnsOf(project)` — the top-level Binder items with their documents.
- `lanesOf(project)` — threads in order, then the unassigned lane.
- `threadStats(columns, thread)` — `{ present, total, longestGap }`.
- `moveBetween(threads, from, to)` — a document's threads after a drag.

### Edge cases
- Thread names are compared exactly but trimmed; a rename onto an existing name merges the
  two.
- A document open with unsaved changes is saved before its threads are written.
- A name with a comma, a quote or a bracket survives the flow list.
- A Project with no parts is one column per document; the screen scrolls sideways.

**Dependencies:** none added.

## As built
- **A name with a comma is written one item per line.** `set_list` writes the flow form
  (`threads: [Main plot, Romance]`) and falls back to a block list when any item holds a
  comma. The index's own reader (`index/extract.rs::flow_list`) used to split on every comma,
  quoted or not; it now shares the quote-aware splitter the writers use, so a hand-typed
  `threads: [a, "b, c"]` is read as two threads either way.
- `front_matter::get_list` was added beside `set_list`: renaming a thread reads the files,
  not the index.
- The component is `ThreadsScreen.tsx`: `Threads.tsx` beside `threads.ts` differs only by
  case, which macOS and Windows cannot tell apart.
- **The longest gap runs from a thread's first card to the end of the book.** Columns before
  it begins are not a gap; columns after its last card are.
- An empty part is still a column. The *No thread* lane is always shown. Removing a thread
  that documents are on asks first.
- A card's tick menu is a small local menu, because the shared one has no checked state.
- The Binder's toolbar gains a **Threads** button, and the palette *Project: Threads*.

## Acceptance criteria
- [x] `threads: [a, "b, c"]` round-trips through `set_list` and `extract`.
- [x] The manifest's `threads:` block round-trips and unknown blocks are still kept verbatim.
- [x] `Project.threads` is the manifest order followed by unlisted threads in use.
- [x] Renaming a thread rewrites every document that carries it and the manifest; removing
      one takes it off both.
- [x] `threadStats` counts presence and the longest gap by column.
- [x] E2E: add a thread, put two documents on it, drag one to another thread, rename the
      thread, and read the result back from the files.
- [ ] **Gate 5:** `docs/qa/stage-5.md` (new rows).

## Tests
- Unit (Rust): `set_list`; manifest threads; `cards_under` threads; rename and remove.
- Unit (TS): `columnsOf`, `lanesOf`, `threadStats`, `moveBetween`.
- E2E: `e2e/threads.spec.ts`.

## Docs to update
ARCHITECTURE.md § Projects, CHANGELOG, plan row 5.10, glossary (**Thread** — proposed),
`docs/qa/stage-5.md`, CLAUDE.md.
