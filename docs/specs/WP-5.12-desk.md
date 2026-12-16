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
- [ ] `pnpm check` green; `pnpm e2e` green.
- [ ] **Gate 5:** rows added to `docs/qa/stage-5.md`.

## Not in this work package
The Folio-level Desk and the Map lens; two lenses side by side; Layouts you assemble yourself
(WP-5.7); tabs on the Desk; Flow.
