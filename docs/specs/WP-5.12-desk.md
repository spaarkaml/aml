# WP-5.12 — The Desk: one working page for planning
**Stage:** 5 · **Depends on:** 5.2, 5.3, 5.8 – 5.11, 7.6, 7.7 · **ADRs:** 004, 011, 013 · **Sessions:** several

## Why
"A single working page which has as many features in as cleanly as possible, so I'm not
clicking around so much" (Bryce, 2026-12-16), for the planning side of the app, leaving the
writing side alone. The design, its mockup and the alternatives rejected are in
`docs/mockups/desk-design.md` and `docs/mockups/desk-mockup.html`; that document is the
detailed reference for this work package and this spec records the decisions and the phases.
The feature-overlap audit of the same day (`docs/audits/2026-12-16-feature-overlap.md`) is the
second input: the Desk is how the Project planning surfaces stop being separate screens.

## Decided by Bryce, 2026-12-16
1. **⇧⌘L switches planning ⇄ writing.** The **Desk** is the planning Layout and the **Page** is
   the writing Layout; each remembers its own lens, selection and panels. (Until now "Desk"
   only meant "the Browser is pinned".)
2. The freeform canvas is the **Whiteboard** (the proposal says "Board"). The Corkboard is
   still never called a board.
3. **Capture has one destination:** a line typed in the Desk's capture field is always an idea
   on the Whiteboard, in every lens.
4. **The Context panel on the Desk carries a compact editor**, with Peek (Space) to widen it.

## Decided here, by default (say so if any is wrong)
- Whiteboards live in `<Project>/whiteboards/` (WP-7.7).
- Arrows move the selection and ⌥-arrows move the thing, in every lens. The note-owned
  diagram editor keeps plain-arrow nudging.
- **⌘N stays New Note on the Desk** (the audit's point: one key, one meaning). The capture
  field is focused by typing with nothing selected, and by its own rebindable command.
- ⌘1–⌘5 are the lenses on the Desk and the tabs on the Page; the lens control sits where the
  tab strip is.
- The Overview stays as home. The Folio-level Desk (design §11) is not in this work package.
- A device whose stored Layout is the old `desk` lands on the **Page** with its Browser pinned
  as it was — nobody is moved onto the new Desk by an update.

## The design in six lines
- One Project in front of you, one thing selected, three regions that answer to that
  selection: the Browser lists what the Project has, the centre lays it out through a
  **lens**, the Context panel shows and edits what is selected.
- **Select, don't open.** A click or an arrow key selects; ⌘↩ or a double-click is the one act
  that leaves for the Page.
- **Lenses:** Whiteboard, Corkboard, Threads, Appearances (only with a story bible), Outliner.
  Switching keeps the selection.
- **Nothing selected is the Project**: goal, where the words are, statuses, threads. The
  Dashboard stops being a screen.
- **The Desk holds nothing.** Lens, selection, camera and widths are per device
  (`aml.desk` in localStorage); every fact shown is a Note's front matter, the manifest, a
  Whiteboard's file or the text (ADR-004).
- The Page — tabs, the editor at its measure, Focus, Typewriter, Zen — is not touched.

## Phases (each leaves the app better if the next never happens)
**1 — The frame, with the lenses that exist.** Each Layout keeps its own panels
(`layout/store`, migrated). `features/desk/`: `DeskScreen` (the centre) and `desk/store`
(lens, selection). In the Shell, when the Layout is Desk and a Project is entered, the centre
is the Desk, the top bar shows the lens control in place of the tab strip, and the path bar
carries the lens's own controls. `ProjectScreen` goes; the Corkboard, Threads and Appearances
mount as lenses. A place in `navigation/screens.ts` becomes "the Desk at a lens". ⌘1–⌘n.

**2 — One selection, and the Context panel follows it.** Cards, Lane heads, Appearances row
and column heads select; double-click or ⌘↩ opens. Selecting a Note loads it into the editor
store through a transient slot, so no tab opens. The Context panel's Desk arrangement: the
Project section first, then the bodies for nothing (the Dashboard's content, re-laid for a
column), a Thread and several. Arrows, ⇧-arrows, Escape. The status bar shows the Project's
figures. **Card edits for the loaded Note go through `properties/edit.ts`**, never through
`projectCardWrite`, or the editor sees its file change under it.

**3 — The Browser's sections, and the text.** On the Desk the Browser is sections — Binder,
Story bible, Whiteboards, Views — with a find field; rows select. The one `NoteEditor`,
mounted compact in the Context panel; Peek widens the panel to 560. ⌘↩ carries the caret.

**4 — The Outliner lens and the keyboard.** A View as the fifth lens, defaulting to this
Project's documents in Binder order with an *In compile* column (which is WP-5.4 done);
⌥-arrows per lens; ⌘A; find-and-dim.

**5 — The Whiteboard lens and capture.** WP-7.7's stage mounted as the first lens with its
selection deferring to the Desk's; drag from the Browser onto the canvas; the capture field
(Return adds, Tab adds linked from the selection); the idea body in the Context panel; *Make a
Note* from an idea.

Order of sacrifice if it runs long: find-and-dim → drag an idea onto a part → Peek → editing
text in the panel (a read-only excerpt is the floor). Phases 1 and 2 are the design.

### The second wave: what phases 3–5 mean now that 1 and 2 are built
Three pieces, built side by side and merged in this order. Where this differs from
`docs/mockups/desk-design.md`, this is right. `features/desk/` holds what they all stand on:
a lens is one entry in `LENSES` (`lenses.tsx`); a thing is selectable by `selectable(ref,
selected)` (`pick.ts`); the selected Note is in the editor without a tab (`sync.ts`); which
place has the centre is `navigation/screens.ts` and `desk/shown.ts`.

**A — The Whiteboard lens and capture (phase 5).**
- The Whiteboard is the Desk's **first** lens (⌘1, and what a device with no stored lens
  sees). The stage and its store move in; `WhiteboardScreen` goes, and so does the
  `whiteboard` place — it becomes the Desk at that lens, showing that file. Which Whiteboard
  is showing is per device, per Project. *Open Whiteboard: …* and *New Whiteboard* in the
  palette go to the Desk at that lens from anywhere. The path bar carries the lens's own
  controls: which Whiteboard (with *New Whiteboard…*, rename, Move to Trash), Shapes, Frame,
  Fit, and whether it is saved.
- The Whiteboard's selection defers to the Desk's: a Note's card is `note:<path>`, so it is
  selected in every lens; an idea, a link and a frame are `idea:`, `link:`, `frame:` with
  `<whiteboard path>#<id>`. There is one selection, and it is `desk/store`'s.
- **Capture:** one field at the foot of the centre in every lens. Return adds an idea under
  the selected card, or at the next free place in view; Tab adds one linked from it. It is
  always an idea on a Whiteboard: the one last shown, or the first time one called *Ideas*,
  made then and not before. In another lens it says where the idea went, with *Show*. Typing
  a letter with nothing selected and no field focused starts capturing, and that first letter
  is in the field. A rebindable command focuses it too. ⌘N stays New Note.
- **An idea selected** (Context panel): what it says, its tone, what it is linked to (each
  selects), and *Make a Note* with its destination. A link selected: its label, its kind,
  Reverse, Remove. A frame: its name and tone.
- A Note with no card on this Whiteboard: the Context panel offers *Place it here*. A Binder
  or Story bible row can be dragged onto the canvas to place its card.
- Nothing unsaved is ever lost: changing lens, Project, Whiteboard or Layout saves first, and
  `beforeLeavingFolio`, `watchQuit` and the update path still do.

**B — The Browser, and the text (phase 3).**
- **The Browser keeps its three tabs on the Desk** — Binder, Boundings, Search. The design
  dropped them there; Boundings are how Bryce keeps kinds of work apart and stay one click
  away everywhere. Nothing about Boundings changes: not what they hold, not what is offered.
- On the Desk the first tab is sections that fold, each remembering whether it is open:
  **Binder**, **Story bible** (by Type; *Add a Story Bible* when there is none),
  **Whiteboards** (with *New Whiteboard…*), **Views**. Rows select as cards do; a Whiteboard
  shows on its lens, a View opens as it does now. The Binder's row of buttons goes on the
  Desk, since the sections and the lens control are those ways.
- On the **Page** the first tab is the Binder *and then the Folio*: the Binder as a section at
  the top, the whole Folio tree beneath it, both folding. Entering a Project used to hide
  every other note behind *‹ Folio*.
- **Text in the Context panel.** With one Note selected on the Desk the panel has a *Text*
  section holding the one `NoteEditor`, compact: the panel's width, no writing modes, no
  Outline. There is one editor, mounted in one of two places, never two, and its undo history
  and caret survive going to the Page (⌘↩ lands where the caret was).
- **Peek** (Space, with a Note selected and no field focused) widens the panel over the centre
  to 560 at the reading size and folds the facts away; Space or Escape puts it back. Arrows
  still move the selection while the caret is not in the text. Escape in the text leaves the
  text, and only then closes Peek, and only then clears the selection.

**C — The Outliner lens, and Label retired (phase 4, and the audit's M6).**
- **Outliner**, the last lens: one row per document in Binder order, parts as headings, the
  columns Title, Synopsis, Type, Status, Words, Target and *In compile*, plus any front-matter
  key the Project's documents use, chosen from a menu and remembered per device per Project.
  Cells edit in place by the writes that exist (the loaded Note through `properties/edit.ts`,
  others through `view_cell_write`; *In compile* through the manifest). A header sorts; a
  third click is Binder order again. It shares the table with `ViewScreen`, which stays what
  it is: a View is Folio-wide and opens in front of either Layout.
- **⌥-arrows move the thing**: earlier and later in the Binder on the Corkboard and in the
  Outliner, to the next Lane in Threads. ⌘A selects everything in the lens.
- **Label is retired, and nobody's file is touched.** It is no longer offered on a card, in
  the Context panel, with several selected, or under *Colour by*. `label:` in a note stays
  where it is, is an ordinary property in Properties, can be a column, and is still searched.
- **Type takes its place**: the Corkboard's *Colour by* is Type, Status or None; a card and the
  Context panel show and set the Type; the colour is the one the Type already has everywhere
  else (`.aml/types.yaml`). A device that coloured by Label colours by Type.

**Dependencies:** none added.

## Glossary (amendments; 1 and 2 have Bryce's yes, the rest are proposed here)
- **Desk** — the planning Layout: one Project laid out through a lens, with the Browser and
  the Context panel pinned beside it. **Page** — the writing Layout.
- **Whiteboard** — see WP-7.7.
- **Lens** *(proposed)* — one of the Desk's arrangements of a Project. Not called a view (a
  View is a saved query), a tab or a mode.

## Acceptance criteria
- [ ] ⇧⌘L from a note in a Project shows the Desk in the lens last used with that note
      selected and in view; ⇧⌘L again returns to the note. Each Layout's panels survive a
      visit to the other.
- [ ] A device on the old `desk` Layout opens on the Page with the Browser pinned.
- [ ] Every lens shows the same selection; switching lens keeps it; the Browser shows it too.
- [ ] Selecting does not open a tab; ⌘↩ and double-click do, on the Page.
- [ ] Editing synopsis, status, label and threads in the Context panel writes the selected
      Note's own front matter with one undo step and no conflict notice.
- [ ] With nothing selected the Context panel shows the Project's goal, words by part,
      statuses and threads; the Dashboard screen is gone.
- [ ] Back and Forward, ⇧⌘C/T/A and Escape behave as WP-5.11 left them, on the Desk.
- [ ] Existing e2e for the Corkboard, Threads, Appearances and the flow pass (ids kept).
- [ ] **A:** on the Desk with nothing selected, type, Return, type, Tab, type, Return: three
      ideas on a Whiteboard, the third linked from the second, on disk with no Save and no
      mouse; from the Corkboard the same field adds to the same Whiteboard and says so.
- [ ] **A:** a Note's card selected on the Whiteboard is selected on the Corkboard and in the
      Binder, and the other way round; selecting its card opens no tab.
- [ ] **B:** a sentence typed in the Context panel's Text is in the note, in one history with
      what is typed on the Page after ⌘↩, whose caret is where it was. There is never more
      than one `.ProseMirror` in the document.
- [ ] **B:** on the Page, with a Project entered, a note outside it can be opened from the
      Browser without leaving the Project. Boundings is one click away in both Layouts.
- [ ] **C:** the Outliner is in Binder order; editing a cell of the selected Note makes no
      conflict; *In compile* is the Binder's tick.
- [ ] **C:** no note's `label:` changes or goes by any of this; a note with one shows it in
      Properties.
- [ ] `pnpm check` green; `pnpm e2e` green.
- [ ] **Gate 5:** rows added to `docs/qa/stage-5.md`.

## As built (2026-12-16)
All five phases, in three pieces merged together. Where it differs from the above:
- **Tab in the capture field** adds what is typed and links the *next* idea from it. Tab on an
  empty field links the next from the selected card. (As first written, Tab linked from the
  selected card, which could not make a chain without the mouse.)
- **A Whiteboard is not closed by leaving it**, only saved. It is the Desk's first Lens, so
  there is no Whiteboard screen: ⌘1 is the Whiteboard and the Corkboard is ⌘2.
- **Space is the pan while the keyboard is on the canvas**; Peek there is its button.
- **The Boundings tab stays** in the Browser in both Layouts, though the mockup dropped it.
- **The compact text hides the note's own "Properties" button**: Properties is a section of the
  same panel.
- **Label**: the Corkboard, Binder and Context panel no longer show or set it. The Rust
  command can still write one and the field is still read; nothing in the app uses either.
- Not built: a word count beside the Text heading; ⇧-arrows to extend on the Whiteboard.
- Only run in Chromium: drag from the Binder to the canvas, Space after clicking a button, and
  the panel's menus want a look in the real Mac app (`docs/qa/stage-5.md` §24–§33).

## Not in this work package
The Folio-level Desk and the Map lens; two lenses side by side; Layouts you assemble yourself
(WP-5.7); tabs on the Desk; Flow.
