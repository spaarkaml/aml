# WP-5.11 — Planning flow: stay where you are, and let the surfaces know each other
**Stage:** 5 (and across 2, 3 and 7) · **Depends on:** 5.2, 5.3, 5.9, 5.10, 7.1, 7.6 · **ADRs:** 004, 011, 013 · **Sessions:** 1

## Why
AML had become good at *holding* a plan and slow at *making* one. A hands-on audit of the
planning surfaces (2026-12-16) found three things, each measured in the running app:

1. **Every "add" threw you off the surface you were planning on.** The Corkboard had no way
   to add a card; *+ Document* in the Binder made `Untitled`, opened it in the editor and
   closed the Corkboard. Appearances did the same for a character. Screens were not in
   Back/Forward and Escape did not close them. Ten scene cards cost about fifty actions.
2. **The diagram editor — the only freeform surface — was slow per item and lost work.**
   Escape discarded an unsaved drawing without asking; undo recorded every pointer move.
3. **The features did not know about each other.** Everything a Project knew about a note
   lived on a screen of its own, a brainstorm in a note had no route to becoming cards, and
   the same action — add, name, leave — worked a different way on every screen.

This work package is the refinements, and the connections.

## One rule for adding
**Name first, in place; Enter creates; the field stays for the next one; nothing navigates;
Escape abandons.** It now holds on the Corkboard (a *+ Card* at the end of each part, and one
for documents in no part), in the Binder (*+ Document*, *+ Part* — which no longer makes a
folder called "New folder"), on Appearances (*+ Character* and the rest), and in a View
(*+ Chapter* when the View asks for one Type). *+ Thread* takes one name and closes, as it
did. One component, `src/app/ui/InlineField.tsx`, is every name field in the Project
surfaces: it commits on Enter or on a blur with something typed, cancels on Escape or empty,
and stops both keys travelling further, so Escape in a field never also closes the screen.
A name is cleaned by `fileNameFor` and a duplicate takes the next free one (`Mara 2`).

## Screens are places (`features/navigation/screens.ts`)
- The history of notes stays in the tabs store. Beside it is one more fact — *this note was
  opened from that screen* — which is all **Back** needs to put the Corkboard, Threads,
  Appearances or a View back, and **Forward** to return to the note. Coming back scrolls to
  the card you were on and rings it for a moment (`.aml-arrived`, found by `data-path`).
- **Escape** closes a screen, unless a field, a menu, a dialog or a floating panel has a
  better claim to it. Clicking the tab you are already on closes the screen in front of it.
- **⌘⇧C, ⌘⇧T, ⌘⇧A** open the Corkboard, Threads and Appearances from wherever you are — the
  Project you are in, or the one the open note belongs to — and land on that note's card.
  They are rebindable like every other shortcut.
- **⌘N with a Project screen in front** makes the note in that Project (`newNoteDir`), not
  beside whatever note is open behind the screen.
- The palette has *Open Project: …* for each Project, and with nothing typed leads with the
  commands run most recently (per device).

## The note knows its Project (`features/context/`)
A **Project** section in the Context panel for any note that is in one:

- **A document:** *The Salt Road · part one · 3 of 24* with previous and next; its synopsis,
  status and label; the Project's threads as chips to turn on and off; the story-bible notes
  its text names; and jumps to the same document on the Corkboard, in Threads and in
  Appearances.
- **A story-bible note:** how much of the manuscript names it, and the documents that do.

Every edit there goes **through the editor**, by the same path the Properties panel takes
(`properties/edit.ts`): one undo step, written by the ordinary save, and no second writer
racing the editor for the file. The section reads; it stores nothing.

## A brainstorm becomes structure (`features/editor/toNotes.ts`)
**Turn List into Notes** (palette, and the editor's right-click menu) makes a note of every
item in the list the caret is in. Whatever is indented under an item becomes that note's
`synopsis`. The notes go beside the note the list is in; in a Project they are documents —
cards — placed in the Binder straight after it, in the list's order. Each item is replaced by
a link to its note in one editor step, so the brainstorm is still the page it was and is now
the index of what it produced, and one undo puts the list back. An item that is already a
link is skipped, so doing it twice makes nothing twice.

## Capture (`features/daily/capture.ts`)
A field at the top of the Overview: a line and Enter adds it to today's Daily note — made if
need be — without opening it, and the field is ready for the next. A Daily note that is
opened now puts the caret at its end, where the adding happens.

## Smaller things that were in the way
- **Appearances reads a card's synopsis** as well as the document's text, so a chapter that is
  still only planned already shows who is in it. The rest of the front matter stays out.
- **An empty property is an empty field.** `role:` with nothing after it showed the word
  "null", and changing any other property rewrote it as `role: null`. It is now shown empty
  and written back as it was typed.
- **A View follows the Folio** (it runs again on a change) and can add a row.
- **The Bounding prompt** remembers "not now" per device. *(As first built it also stopped
  asking about a Project's notes and Daily notes; that was withdrawn the same day at Bryce's
  word — a Bounding is a theme a note has, not a place it is kept, so every note is offered
  them. Only Templates are not asked about.)*
- **Auto-title** (WP-3.12) never fired for a note made inside a Project or with the Browser
  hidden: `createNote` asked for a rename field that no mounted tree could show or clear.
  A rename is now asked for only where it can be shown (`browserShowsRename()`), and the
  Binder shows and clears it itself.
- **A rename kept nothing.** Renaming a document lost its place in the Binder and its *left
  out of the compile* line, because `entry_rename` does not remap manifests. The Project store
  now follows renames (`renameFollowers` in the Folio store) and rewrites the order. Doing
  this in Rust, as Boundings already are, is the cleaner follow-up.

## The diagram editor
- Closing a drawing with unsaved changes asks first; Escape in a field only leaves the field.
- One undo step per gesture: a whole drag, a burst of typing.
- A tool stays armed; double-click on empty canvas adds a shape; typing straight after
  placing one labels it.
- A neutral **Card** shape leads the palette (a new family, *Basics*); a new link is *Leads to*
  (`leads`, drawn as the plain arrow) and a new group is called "Group". Every existing kind
  stays — fourteen node kinds and ten link kinds now — so saved diagrams open as they were: a
  0.6.0 drawing with every old kind re-saves byte for byte.
- Multi-select (Shift-click, or a box dragged on empty canvas), ⌘A, ⌘D to duplicate with the
  links between the copies, arrow keys to nudge by 4 and Shift-arrow by 20. **A drag on empty
  canvas therefore no longer pans**: Space-drag or the middle button does.
- The page grows on whichever side is overrun, by a negative `viewBox` origin rather than by
  moving the content: the `size` record gains optional `x=`/`y=`, written only when non-zero.
  The format is still `aml-diagram 1`; 0.6.0 ignores the corner and reads `card` as `note`
  and `leads` as `directed`. The page never shrinks by itself — *Fit to drawing* does that.
- Two-finger scroll pans and pinch or ⌘-scroll zooms, as on the link graph; a whole-notch
  mouse wheel zooms. WKWebView reports a pinch as `gesturechange`, which is handled but can
  only be tried in the real app.
- The panel takes and traps focus, and its keys no longer reach the app's shortcuts.
- A drawing that cannot be read (foreign or damaged SVG) now disables Save instead of letting
  it overwrite the file with an empty page.

## One card, one menu
A card is the same thing on the Corkboard and in Threads, and a Binder row is the same
document: all three have one menu — Open, Rename, Threads, Leave out of / Include in compile,
Move to Trash. Loose top-level documents share one column and one accurate heading; an empty
part takes a dropped card; Label and Status offer the values the Project already uses; a new
document keeps the place it was added in.

**Dependencies:** none added.

## As built
- Three hands built this: the connections (screens, the Project section, list into notes,
  capture, Views) on `main`, and the diagram editor and the Project surfaces each in a
  worktree, merged without conflict.
- The loose heading is *Not in a part*, or *Documents* in a Project with no parts; the
  Corkboard always ends with one such group so there is always a *+ Card*.
- A new story-bible note is no longer opened when it is made; its row appears at once and its
  counts arrive when the index has caught up.
- `threads.ts::Column` is now `{ part, key, name, documents }`, built on `project.ts::groupsOf`
  so the Corkboard and Threads cannot disagree about what a column is.
- `CardMenu.tsx` is shared; the card components themselves are not.
- Known and left: trashing, from a card, the note that is open in the active tab activates the
  next tab and so closes the screen; with several loose groups the `add-card-` test ids repeat.
- Checks on the merged tree, 2026-12-16: `pnpm check` exit 0 (534 unit tests, 162 Rust) and
  `pnpm e2e` 160 passed, both locally. The real-app checks no browser run can make — trackpad
  pinch and two-finger pan in WKWebView, a card dragged into an empty part, the Binder's rename
  field with the real watcher — are in the QA rows.

## Acceptance criteria
- [x] Back returns to the screen a note was opened from and Forward to the note; Escape and a
      click on the active tab close a screen (`e2e/flow.spec.ts`).
- [x] The Project section shows a document's place and card, writes status and threads to the
      note's own front matter, and walks to the next document (`e2e/flow.spec.ts`).
- [x] A two-item list becomes two notes in Binder order after their source, the items become
      links, and a second run makes nothing (`e2e/flow.spec.ts`, `toNotes.test.ts`).
- [x] Two thoughts captured from the Overview are two list items in today's note
      (`e2e/flow.spec.ts`, `capture.test.ts`).
- [x] A View of one Type adds a note of that Type; a View of none offers nothing
      (`e2e/flow.spec.ts`, `view.test.ts`).
- [x] An empty key round-trips as `key:` (`properties/frontmatter.test.ts`).
- [x] A synopsis that names a character counts as an appearance (`bible.rs` tests).
- [x] Cards are added in a row on the Corkboard without leaving it; a part is named in place;
      characters are added in a row on Appearances; an Untitled note in a Project is named
      from its heading (`e2e/project.spec.ts`, `e2e/bible.spec.ts`).
- [x] A dirty diagram asks before closing; one ⌘Z undoes one drag; two shapes are placed
      without re-picking the tool; typing after placing labels (`e2e/diagram.spec.ts`).
- [ ] **Gates 3, 5 and 7:** the rows added to `docs/qa/stage-5.md` and `docs/qa/stage-7.md`.

## Not in this work package
- **The Board and the Desk.** A freeform canvas with its own file whose cards can be notes,
  and one planning page with lenses and an inspector. Both are designed next and are 0.7.0;
  the diagram-editor work here is their foundation.
- **Flow** — quests and branches drawn from `next:` / `requires:`.
- **Dragging a note from the Browser onto a lane or a card grid.** Three private drag types
  still do not know each other.
- **A shared dialog shell and screen header.** Twelve screens still build their own.
