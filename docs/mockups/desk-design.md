# The Desk — one working page for planning

Design proposal, 2026-12-16. Mockup: `desk-mockup.html` beside this file (open it in a browser; no network needed). Screenshots: `screenshots/`. Nothing in the repository was changed.

## 1. The idea in five sentences

The Desk is the planning half of AML and the Page is the writing half; ⇧⌘L goes between them and each remembers where you were. On the Desk there is **one Project in front of you, one thing selected, and three regions that all answer to that selection**: the Browser lists everything the Project has, the centre lays the same cards out one of five ways, and the Context panel shows — and edits — whatever is selected. Nothing on the Desk opens anything: you select, and the facts and the text come to you. A field at the foot of the centre takes a thought and makes it a card without moving you. The Page, with Typewriter, Focus and Zen, is not touched.

The request was "as many features as cleanly as possible, so I'm not clicking around". The count, against today's app: the four Project screens, the Dashboard, the Project section of the Context panel, the Binder, the story bible's list, a View and (when it exists) the Board are all on screen or one keystroke away, with no screen change in between. What is *not* on the Desk is listed in §14, on purpose.

## 2. Principles

1. **Select, don't open.** A click, or an arrow key, selects. The Context panel follows. Opening (⌘↩, double-click) is the one deliberate act that leaves for the Page.
2. **One selection, everywhere.** The selection is a Note (or an idea, or a Thread), not a card in a particular lens. It is lit in the Browser and in whichever lens is showing, and it survives a change of lens. This is the thing that makes the features one app.
3. **Lenses are arrangements, not places.** Board, Corkboard, Threads, Appearances and Outliner are five ways of laying out the same Project. Switching is ⌘1–⌘5 and costs nothing: no load, no lost selection, no lost scroll.
4. **Adding never moves you.** WP-5.11's rule (name first, in place; Return creates; the field stays; Escape abandons) is kept and given one more instance — the capture field — which is the same in every lens.
5. **Nothing selected is still something.** With no selection the Context panel is the Project itself: the goal, where the words are, the statuses. The Dashboard stops being a screen.
6. **The Desk holds nothing.** Every fact shown is read from a Note's front matter, the manifest, a Board's file or the text; every edit is the same atomic write those already use. What the Desk itself remembers (lens, selection, camera, widths) is per device and never enters the Folio.

## 3. Anatomy

The Shell's four rows are unchanged (`52px` top bar, `28px` path bar, body, `28px` status bar), so nothing jumps when the Layout changes.

| Region | Where | Size | What it is |
|---|---|---|---|
| **Top bar** | row 1 | 52 | Monogram · Browser toggle · the Project pill (now a pop-up: other Projects, *Whole Folio*) · **the lens control where the tab strip is on the Page** · `Desk | Page` · mode · Settings · ⌘K · Context toggle |
| **Path bar** | row 2 | 28 | Left: `Home › The Salt Road › Board › Act two — what if ▾` — the last segment is the lens's own document where it has one (which Board, which View). Right, ending at the centre's right edge: the lens's own controls (Link, Frame, zoom · Colour by + key · Columns) |
| **Browser** (navigator) | left, floating card | 240 (216 at ≤1360, 264 at ≥1800), resizable 200–360 | The Project's things in four sections: **Binder** (parts and documents, status dot, part word counts), **Story bible** (every bible Note with its Type's icon and how many documents name it), **Boards**, **Views**. Each row selects; each row drags onto the centre. A find field at the top filters it. No header, no tabs. |
| **Centre** | between the panels | the rest; never below 640 | The lens. The Board runs on a dot grid; the others scroll. |
| **Capture** | floating, foot of the centre | ≤460 × 38, 14 from the bottom | *New idea*. Present in every lens. |
| **Context** (inspector) | right, floating card | 320 (296 at ≤1360, 380 at ≥1800), resizable 280–420; **Peek** widens it to 560 over the canvas | Whatever is selected (§6), with a two-button foot: *Peek* and *Open on the Page*. |
| **Status bar** | row 4 | 28 | The Project's figures where a note's are on the Page: `12,480 of 90,000 words · 14%`, `+412 today`, what is selected; Saved, sync, version as now. |

Both panels are the existing `SidePanel` cards (surface, `--aml-radius-lg`, `--aml-shadow-2`, 8px inset), drawn without their headers: on the Desk they are pinned by definition, and the toggles are in the top bar. The ground is `--aml-bg`; cards are `--aml-surface` on `--aml-shadow-1`; the selection is a 2px `--aml-primary` ring plus `--aml-shadow-2`. No new colour, radius, size or shadow is needed. (The mockup uses a few literal sizes — 10px paddings, 18/20/22px control heights — that the build must snap to tokens; `tokens.test.ts` would fail them.)

## 4. The lenses

| ⌘ | Lens | What it is for | What a card is | Its own controls |
|---|---|---|---|---|
| 1 | **Board** | Where ideas go before they have an order. Free position, links, frames. | An **idea** (tinted, text only, lives only in the Board's file), or a **Note's card** (white: a document with status dot, title, synopsis; a story-bible Note as a pill with its Type's icon). | Which Board (path bar pop-up, and the Browser's Boards section); Link ⌘L; Frame ⌥⌘G; zoom, fit. |
| 2 | **Corkboard** | Order. The Binder as cards by part. | A document. Unchanged from WP-5.3, plus selection. | Colour by Status / Label / None, with the key. |
| 3 | **Threads** | Where each strand runs and where it drops out. | A document in a Lane × part cell; the Lane head selects the Thread. | Colour by; *+ Thread*. |
| 4 | **Appearances** | Who and where, against the manuscript. Shown only when the Project has a story bible. | No cards: a row is a bible Note, a column a document, a dot is how often it is named. Row head and column head both select. | Columns: Documents / Parts. |
| 5 | **Outliner** | The table: every document with its properties, sortable, editable in the cell. | A row. | Which View (path bar pop-up, and the Browser's Views section); Columns. |
| later | **Flow** | Quests and branches, drawn from `next:` / `requires:`. | A document; an arrow is a property. | — |

Two decisions inside that table:

- **A View is the Outliner lens with a different query.** The Outliner (WP-5.4, never built; the glossary already has the word) is the View "this Project's documents"; the story bible's seeded Views (Cast, Places…) and any saved View open in the same lens. `ViewScreen` stops being a screen in front of everything and becomes the centre of the Desk, and a row selects exactly as a card does. This answers "where do Views live".
- **The link graph is not a Project lens.** Inside a Project it answers a question about one Note, so it is a section of the Context panel (as now). Across the Folio it *is* the main surface — see §11.

The Board lens is the only one that shows things that are not in the Binder, and a Project can have several Boards, because a Board is a file (`.svg` carrying its model, as the diagram editor already writes). The other lenses are derived and there is exactly one of each.

## 5. The selection model

- The selection is a set of **references**, held in one small store (per device, not persisted across launches): `note:<path>` · `idea:<board>#<id>` · `thread:<name>` · `part:<rel>` · `link:<board>#<id>` · `frame:<board>#<id>`.
- Every lens and the Browser render "selected" from that store; none keeps its own.
- **Click** selects. **⇧-click / ⌘-click** adds or removes. **Drag on empty Board** is a marquee (two-finger scroll pans). **Click on empty centre** or **Escape** clears.
- **Switching lens keeps it.** If the selected Note has no card in the lens you switch to (a bible Note on the Corkboard; a document not placed on this Board) the Context panel still shows it, and on the Board offers *Place it here*.
- **Arriving from the Page** selects the note you were writing and scrolls the lens to it (`arriveAt`, which exists).
- A selected Note is **loaded into the editor store** (debounced ~120 ms while arrowing), which is what lets the Context panel edit it through the one path that already exists. See §6 and the risk in §18.
- Links touching the selection are drawn in `--aml-primary`; in Appearances the selected document's column and the selected bible Note's row are tinted.

## 6. The Context panel, by what is selected

| Selected | Head | Body, top to bottom | Foot |
|---|---|---|---|
| **Nothing** | *The Salt Road* · Project · 9 documents in 3 parts | **Goal** ring, target, deadline (the manifest's fields, editable) · **Where the words are** by part · **By status** (a row filters every lens to that status) · **Threads** as chips (a chip selects the Thread) | Compile… · Statistics |
| **A document** | Title (rename in place) · *Part two · 5 of 9* · ‹ › | *Not on this Board → Place it here* (Board only) · **Synopsis** · **Status**, **Label** (values the Project already uses) · **Threads** chips, on/off · **Named here**: bible Notes found in its text, each a chip that selects that Note · **Text**: the note itself in a compact editor, word count beside it · Links and other Properties, collapsed | Peek (Space) · **Open on the Page** (⌘↩) |
| **A story-bible Note** | Name · *Character · Story bible* | Its Type's fields (the Template's front-matter keys: Role, Wants…) · **Appearances**: one mark per document in Binder order, then the documents that name it with counts — each selects that document · **Text** · Aliases, Links, collapsed | Peek · Open on the Page |
| **A Thread** | Name · *A Thread · 5 of 9 documents* | **Name** (renaming renames it in every document — `renameThread`) · **Where it runs**: the same strip, in the Thread's colour, with gaps showing · **Documents on it**, each selects | Move lane up ⌥↑ · down ⌥↓ |
| **An idea** (a card that is not a Note) | *An idea* · On the Board · not yet a Note | **What it says** · **Colour** (the four mark tones) · **Linked to** (each selects) · **Make it a Note**: a destination pop-up — a document in *part n*, a Character / Place / Faction / Item in the story bible, or a Note outside the Binder | **Make a Note** (⌥⌘N) |
| **A link** | *owes* · Mara → The Salt Guild | Label · Kind (the nine the diagram model has) · *later, between two Notes:* what it means — nothing, `next:`, `requires:`, or a `[[Link]]` written into the source Note | Reverse · Remove |
| **A part / a frame** | Name | Words, documents, statuses; *Include in compile* · for a frame: tone, and *Make a part from this frame* (later) | — |
| **Several** | *3 selected* · words if documents | The list (each row narrows to that one) · **Status**, **Label** showing *Mixed* · **Threads** — "put all of them on" · **Together**: Link in order ⌘L, Frame ⌥⌘G, Make Notes | Deselect |

**How much of a Note the panel edits before it hands over.** Everything a card shows, always. The text too, with the real editor — same markdown, same save, same undo — but *compact*: the panel's width, no writing modes, no Outline, no History, no split. **Peek** (Space) widens the same panel to 560 at the reading size and folds the facts away; Space or Escape puts it back. That is enough for "fix the line I just thought of" and for writing the first paragraph of a scene from its card. Anything you would call a writing session is ⌘↩: the Page opens on that note with the caret where the panel had it. There is one editor, mounted in one of two places, never two.

## 7. Capture, and thought → card → Note

**The capture field** sits at the foot of the centre in every lens. Its rule is the house rule: type, Return, it is a card, the field is still focused for the next.

- It always makes an **idea on the Board** — the Board that is showing, or the one last shown, or (the first time) a Board called *Ideas*, made then and not before. One destination, the same from every lens, so there is nothing to learn. From another lens a toast says *Added to the Board "Act two — what if" · Show*.
- **Return** places it under the selected card, or at the next free place in view. **Tab** places it to the right of the selected card *with a link from it* — so a chain of thought is type, Tab, type, Tab.
- **With nothing selected, typing is capturing**: any printable key focuses the field and lands in it. The mouse is not needed to start.
- It does **not** make documents. A document is added where order is decided: *+ Card* at the end of a part on the Corkboard, *+* in the Binder, exactly as WP-5.11 left them.

**The fewest steps:**

| From | To | Steps |
|---|---|---|
| a thought | an idea on the Board | type · Return *(2; no click, no naming dialog)* |
| a thought, linked to the last | an idea with an arrow | type · Tab |
| an idea | a document in the Binder | drag it onto a part in the Browser *(1 gesture, and it says where)* — or ⌥⌘N, which uses the destination last chosen |
| an idea | a Character | ⌥⌘N with *A Character in the story bible* — or drag onto the Story bible section |
| a bible Note or a document | a card on the Board | drag it from the Browser onto the canvas |
| a card | writing it | ⌘↩ |

Making a Note from an idea takes the first line as the title and the rest as the synopsis, creates the Note through the ordinary create command, and **the card stays where it is and becomes that Note's card** — its links and its place in a frame are kept. One undo puts the idea back.

## 8. Keyboard

On the Desk. Every one is a registered, rebindable command. The mouse is optional for all of it.

| Keys | Does |
|---|---|
| ⇧⌘L | Desk ⇄ Page (as now) |
| ⌘1 … ⌘5 | Board · Corkboard · Threads · Appearances · Outliner. *(On the Page ⌘1–9 is "the nth tab"; on the Desk the lens control is where the tabs are, and the same keys mean the nth lens.)* |
| ⇧⌘C · ⇧⌘T · ⇧⌘A | Kept: from anywhere, the Desk at that lens, on the open note's card |
| ← ↑ → ↓ | **Move the selection** — to the nearest card in that direction on the Board; by cell in the grids; by row in the Outliner and the Browser |
| ⇧ + arrows | Extend the selection |
| ⌥ + arrows | **Move the thing**: nudge on the Board; earlier/later in the Binder on the Corkboard; to another Lane in Threads (which changes its `threads:`) |
| ⌘A · Escape | Select all in the lens · close Peek, else clear the selection |
| Space | Peek: widen the Context panel onto the selection's text. Space again closes. *(Held with a drag it pans the Board, for a mouse with no scroll gesture.)* |
| ↩ | Edit the selected card's title or text in place. In that field: ↩ commits and makes the next card below; Tab commits and makes a linked one; Escape on an empty one ends. |
| ⌘↩ | Open on the Page |
| any letter, nothing selected | Capture |
| ⌘N | Focus the capture field (on the Page ⌘N is still New Note) |
| ⌥⌘N | Make a Note from the selected idea(s) |
| Tab / ⇧Tab, a card selected | New idea linked from it / linked to it |
| ⌘L | Link: with two or more selected, in selection order; with one, arm a link — arrows choose the target, ↩ confirms |
| ⌥⌘G | Frame the selection (Board) |
| ⌘D · ⌫ · ⌘⌫ | Duplicate an idea · take the card off the Board (never deletes a Note) · move the Note to the Trash |
| ⌘F | Find in this Project: filters the Browser and dims what does not match in the lens |
| ⌘0 · ⌘= · ⌘− | Fit · zoom in · zoom out (Board) |
| ⇧⌘E · ⇧⌘I | Browser · Context, shown or hidden (as now) |
| ⌘[ · ⌘] | Back and Forward (as now; the Desk at a lens is a place in `navigation/screens.ts`) |

**One change to something just shipped:** arrow keys on the diagram stage currently nudge. On the Desk they must move the selection, or the keyboard cannot get around; nudging becomes ⌥-arrows, and the same pair — *arrows select, ⌥-arrows move* — holds in every lens. The note-owned diagram modal can keep plain arrows if you would rather not touch it.

## 9. Empty and first-run

**A new Project, day one** (mockup: status bar → *Day one*). Nothing is seeded, in keeping with the story bible's rule.

- **Browser:** *Binder — No documents yet. + Part, + Document* (inline name fields) · *Story bible — + Add a Story Bible* · *Boards — The first idea you add makes one.* · *Views — None yet.*
- **Centre:** the Board lens, a clear dot grid, one heading and one sentence: *Start anywhere. Type an idea and press Return…*, three key hints under it, and **the capture field already focused**. The empty state is the capture field; there is no button to press first.
- **Context:** the Project — its title, *No target yet. A target and a deadline are optional.*, the two fields, and *Add a Story Bible*.
- The first Return makes the Board file and the first card, in the middle of what you are looking at.
- Corkboard, Threads, Appearances and Outliner on an empty Project say what they arrange and where to add it, in one sentence each; Appearances is absent until there is a story bible.

**The first time the Desk is ever shown** on a device: no tour. The lens control's tooltips carry the shortcuts, and `⌘/` (Shortcuts) lists the Desk's keys under their own heading.

**A lens with nothing for the selection:** stays as it was; the Context panel explains (*This document is not on this Board. Place it here.*).

## 10. Width

Checked in the mockup at each of these.

| Window | Browser | Context | Centre | Behaviour |
|---|---|---|---|---|
| **1280 × 800** (13-inch) | 216 | 296 | 720 | Both stay pinned. Corkboard is 3 columns; Threads' three parts fit; the Board's working area is about 700 × 690. The lens control drops to 8px segment padding; below 1180 it goes to icons with tooltips. The Browser scrolls (Views fall below the fold). |
| **1440 × 900** | 240 | 320 | 832 | The reference. Everything in §3 at its stated size; the Browser's four sections fit without scrolling for a 9-document Project. |
| **1920 × 1080 +** | 264 | 380 | 1,228 | The Context panel's text area grows (to 340 high) so a scene's opening reads without Peek. Corkboard is 5–6 columns. Nothing else is added: a wide display gets more canvas, not more panels. |
| **< 1180** | floats | floats | all | The panels go back to overlays (the existing unpinned behaviour); Space and ⇧⌘I summon the Context panel. |

Peek is always an overlay on the right of the centre; the canvas does not reflow under it.

## 11. Folio-level and Project-level

The Desk always has a **scope**, shown in the top bar's pill: a Project, or the whole Folio. `⇧⌘L` from a note in a Project lands in that Project; from any other note, in the Folio.

**The Folio Desk** is the same frame with different contents — and it is where the things that were never a Project's go:

- **Browser:** *Projects* (enter one: the scope changes) · *Boundings* (selecting one scopes the lenses to it) · *Boards* (Folio-level Board files) · *Views*.
- **Lenses:** **Map** (the link graph — it is already drawn as a map of Bounding territories; a bead selects a Note) · **Board** · **Views** (the same table lens).
- **Context, nothing selected:** the Folio — this week's Daily strip, Recent, counts. A selected Note that is in no Project shows Properties, Backlinks and Text; a selected Bounding shows its notes.
- **Capture:** an idea on the Folio's Board; ⌥↩ instead sends the line to today's Daily, which is what the Overview's field does now.

That makes the **Overview** the thing the Folio Desk eventually absorbs. I would not do that in the first release: the Overview stays as home, and the Folio Desk is the last phase (§17), because the Project Desk is where the hours go.

## 12. Desk ⇄ Page

- **Desk → Page:** ⌘↩ or a double-click opens the selected Note as a tab and switches Layout; ⇧⌘L with a Note selected does the same; with nothing selected it returns to the tab you last had. The Page is exactly today's: tab strip, path bar, the editor at its measure, the Browser and Context panels in whatever state *the Page* last had them.
- **Page → Desk:** ⇧⌘L (or Back, if you came from the Desk) shows the Desk in the lens you left, **with the note you were writing selected and scrolled to**. "Where does this scene sit" is one key from anywhere in the manuscript.
- **Each Layout remembers its own panels.** Today `toggleLayout` applies a preset and forgets; that has to change so that pinning the Browser on the Page survives a visit to the Desk.
- **Writing modes belong to the Page.** Focus, Typewriter and Zen are untouched and do nothing on the Desk; entering Zen from the Desk goes to the Page first. The compact editor in the Context panel has none of them.
- **Selecting on the Desk does not open tabs.** A selected Note occupies one transient slot; it becomes a tab only on ⌘↩ or when you edit its text.

## 13. What is merged, moved or removed

| Today | Becomes |
|---|---|
| `ProjectScreen` (a screen with tabs and a close button) | **Removed.** Its tabs are the lens control; its body is the Desk's centre. |
| `Dashboard` | **Moved** into the Context panel as the nothing-selected body. Its three buttons (*Corkboard*, *Open the first document*, *Add a Story Bible*) go: the first two are redundant on the Desk, the third is in the Browser. |
| `Corkboard`, `ThreadsScreen`, `AppearancesScreen` | **Kept**, as lenses. They lose their own outer padding and toolbar (moved to the path bar) and read selection from the shared store. Clicking a card selects instead of opening; double-click opens. |
| `ViewScreen` | **Kept**, as the Outliner lens's body; stops covering the page. |
| `BinderPanel` | **Kept** on the Page as it is. On the Desk it is the first section of the Browser, without its own *Corkboard* / *Threads* buttons (the screenshot of today's app has three *Corkboard* buttons on one screen). |
| `ProjectSection` (Context panel) | **Promoted**: it is already the document and bible-Note bodies of §6. It gains the Thread, idea, several and nothing bodies around it. On the Page it stays as it is. |
| `ContextPanel` | On the Desk, a different arrangement of the same sections: Project facts first, **Text** added, Outline dropped, Properties / Backlinks / Graph collapsed. |
| `LeftPanel`'s `Binder | Boundings | Search` control | Page only. On the Desk the Browser has sections and a find field instead. |
| `DiagramScreen` (modal) | Stays for diagrams that belong to a note. `DiagramStage` / `DiagramBody` are what the Board lens mounts. |
| `GraphScreen` | Unchanged now; the Folio Desk's Map lens later. `GraphPanel` stays in the Context panel. |
| `Overview` | Unchanged now; see §11. |
| The top bar's Project pill | Stops opening the Dashboard; becomes the scope pop-up. |
| `layout: "desk" | "page"` | Keeps its two names and its shortcut; changes what Desk means. |
| The Overview's capture field (`daily/capture.ts`) | Kept; the Desk's field is a second caller with a different destination. |

## 14. Deliberately left out

- **Two lenses side by side.** It is the obvious thing to do with 1920 pixels, and it doubles every question about selection, focus and keys. The shared selection gets most of the benefit: select on the Board, ⌘3, and you are looking at the same card in Threads.
- **Layouts you assemble yourself** (WP-5.7's "pin any panel, save named Layouts"). The Desk is one arrangement that someone decided; the request was to stop arranging.
- **Tabs on the Desk.** Tabs are the Page's. A Desk with tabs is the Page with extra steps.
- **Statistics, Goals history, Compile, Settings, Sync, History, Conflicts.** They are reached from the Desk (a button, the palette) and remain what they are. They are not planning.
- **The Outline, Focus/Typewriter/Zen, split and Stitch in the Context panel's editor.** That is the Page.
- **Freehand drawing, images and stickers on the Board.** Still not wanted (Q15); cards, links and frames are the vocabulary.
- **A tray of unsorted ideas outside any Board.** It would need a file format of its own to hold what a Board already holds. Unplaced ideas are simply ideas on the Board, outside any frame.
- **Comments, collaboration, presence.** Single author.
- **Automatic layout of the Board.** Position is the meaning (WP-7.1's argument, unchanged). Flow, later, is the lens that lays things out by rule.

## 15. Two directions considered and rejected

**A — "Mission control": every surface at once, as tiles.** Corkboard, a Threads strip, the graph, the statistics and the open note in a grid of panes on one screen. It is the literal reading of "as many features jammed in as possible", and it fails at 1280 wide, where six tiles are each too small to work in; it also gives six scroll positions, six selections and no primary surface, which is a dashboard you look at rather than a desk you work on.

**B — "Everything is the Board": one infinite canvas with the other views embedded in it.** The Corkboard, the Lanes and tables become objects you place on the canvas beside your ideas, in the manner of Heptabase or Miro. It is seductive because the Board is the thing most wanted. But the ordered views are laid out by rule and scroll, and a scrolling region inside a pannable canvas is where trackpads and keyboards both go wrong; finding a view would mean panning to it; and the Board's file would have to describe derived things, which breaks "the Desk holds nothing".

## 16. Where this departs from the starting hypothesis

The frame — navigator, one surface with lenses, inspector, shared selection, capture, ⇧⌘L as the switch — holds, and I kept it. The changes:

1. **The Dashboard is not a lens.** It is the Context panel with nothing selected. A lens that shows no cards has no selection to share, and "nothing selected" otherwise wastes the panel.
2. **The left is more than the Binder.** It lists the story bible, the Boards and the Views too. Without that a Character can only be reached through Appearances, and nothing can be dragged onto the Board except documents.
3. **"Board" is a lens with a document, and so is the table.** A Project has many Boards and many Views; the lens shows one, and the path bar's last segment says which. Views get a home as the Outliner; the graph does not become a Project lens at all.
4. **The inspector's editor is the one editor, not a second small one.** Selection loads the Note into the existing editor store, and the compact editor is the same component mounted in the panel. Peek is that panel widened, not another surface.
5. **Capture has one destination.** Not "adds to whatever the lens adds" — always an idea on the Board. Documents are still added where their order is decided.
6. **Arrows select; ⌥-arrows move.** The hypothesis left the keyboard open; this is the rule that makes five lenses feel like one, and it changes the nudge that shipped this week.
7. **Each Layout remembers its panels.** Otherwise making ⇧⌘L the planning/writing switch costs anyone who writes with the Browser pinned.

## 17. Hard rules, and what is stored where

| Thing | Where | Why it is allowed |
|---|---|---|
| Lens, selection, Board camera, panel widths, last capture destination, last scope | `localStorage` via zustand `persist` (`aml.desk`, alongside `aml.layout`) | Per device; never in the Folio (ADR-004) |
| A card's synopsis, status, label, threads | The Note's own front matter | As now; written through the editor when that Note is the one loaded, else through `projectCardWrite` / `noteThreads` |
| An idea's text, colour, position; links; frames | The Board's `.svg`, model one item per line in `<metadata>` (`diagram/format.ts`) | User content, a plain file, merge-friendly, written by `asset_write_text`-style atomic write |
| A Note's card on a Board | A line in the Board's model naming the Note | **Risk:** a rename must follow into Board files — see §18 |
| Order of documents | `project.aml.yaml` | As now |
| Which Board files a Project has | The folder (`<Project>/boards/*.svg` proposed) | The folder is the structure; nothing lists them |

No file system access from the webview (every read and write above is an existing or Board-WP Rust command). **No new dependency.** No token added. The words used in the interface are the glossary's: *Browser* and *Context* for the panels (not "navigator", "inspector" — those are this document's shorthand), *Corkboard* never "board". Two glossary entries need Bryce's yes (§20): **Desk** and **Page** as Layouts with these meanings, and **Board**.

## 18. Build plan

Each phase ships on its own and leaves the app better if the next never happens. S ≤ half a day, M 1–2 days, L more.

**Phase 1 — The frame, with the lenses that exist. (M)**
`layout/store`: each Layout keeps its own `left`/`right` instead of a preset; migration v3. New `features/desk/` with `DeskScreen` (the centre) and a `desk/store` (lens, selection). `Shell`: when `layout === "desk"` and a Project is entered, the centre is `DeskScreen`, the top bar swaps `TabStrip` for the lens control, `Breadcrumb` gets a Desk variant with a slot for lens controls. `ProjectScreen` is deleted; `Corkboard`, `ThreadsScreen`, `AppearancesScreen` mount as lenses with their toolbars lifted out. `navigation/screens.ts`: a Place becomes "the Desk at a lens". ⌘1–⌘4. No selection yet — cards still open on click.
*Reuses:* all three screens unchanged inside. *Risk:* e2e specs that find `project-screen` / `project-tab-*` test ids (keep the ids on the new elements). *Outcome:* already one fewer layer — no screen to open and close.

**Phase 2 — One selection, and the Context panel follows it. (M–L)**
`desk/store` selection; `Corkboard`'s `Card`, `ThreadsScreen`'s cards and Lane heads, `AppearancesScreen`'s row and column heads take `selected` and call `select`; click selects, double-click / ⌘↩ opens. `tabs/store` gets a transient slot so selecting does not open tabs; selecting a Note calls `useEditorStore.open` (debounced). `ContextPanel` gets a Desk arrangement: `ProjectSection` first (unchanged — it already reads the editor store), then the new bodies: nothing (`Dashboard`'s content re-laid for a column; `Dashboard.tsx` then deleted), Thread, several. Arrows / ⇧-arrows / Escape. Status bar shows Project figures.
*Risk — the big one:* `projectCardWrite` and `noteThreads` write a Note's front matter from Rust while that same Note is now loaded in the editor. Today that only happens when a card's Note happens to be the open tab; on the Desk it is the normal case. Card edits for the loaded Note must go through `properties/edit.ts` (as `ProjectSection` does) or the editor will see its file change under it and raise a conflict. Needs a test before anything else in this phase. *Second risk:* a dirty Note must be saved before selection moves on (`open` presumably does; verify).
*Cut first:* the several-selected body (leave multi-select for Phase 4).

**Phase 3 — The Browser's sections, and the text. (M)**
`LeftPanel`: on the Desk, sections instead of the segmented control — `BinderPanel` (minus its screen buttons), a Story bible list (from `projectAppearances` rows, which are already fetched), Boards, Views; find field. Rows select. `NoteEditor` mounted compact in the Context panel when the Layout is Desk (it is a singleton; it moves, it is not copied); Peek widens the panel. ⌘↩ carries the caret.
*Risk:* `NoteEditor` assumes the page's width and its menus (slash, selection toolbar, table) assume room; they need a narrow mode or to be off below ~480. Typewriter and Focus extensions must be inert here. *Cut first:* Peek (the compact editor alone is useful); then editing (a read-only excerpt with *Open on the Page* is the floor).

**Phase 4 — The Outliner lens and the keyboard. (S–M)**
`ViewScreen` as the fifth lens, defaulting to the Project's documents; the Browser's Views open in it; ⌘5. ⌥-arrows per lens (`dropPlan` / `noteThreads` already do the moves); ⌘A; ⌘F find-and-dim; multi-select body.
*Risk:* small. *Cut first:* ⌘F dimming.

**Phase 5 — The Board lens and capture. (L; depends on the Board work package)**
Assumes the Board WP delivers: a Board as its own file, the unbounded stage, cards that reference Notes. The Desk adds: `DiagramStage`/`DiagramBody` mounted as lens 1 with selection wired to `desk/store` (the stage has its own selection today — it must defer to the shared one for Note cards); drag from the Browser onto the stage; the capture field (`desk/Capture.tsx`, using `InlineField`); Tab-to-link; the idea body in the Context panel; *Make a Note* (create command + rewrite one line of the Board's model, one undo); drag an idea onto a part.
*Risks:* (a) **renames** — a Board names Notes, and the link-rewrite pass on rename only knows `.md`; either Board files join that pass (Rust, with a Snapshot-equivalent) or a Note card stores a `[[Link]]` and tolerates a stale one. This needs deciding in the Board WP, not here. (b) Two selections (stage and Desk) drifting. (c) Arrow keys: select versus nudge (§8).
*Cut first:* drag-to-part (⌥⌘N covers it); then Tab-to-link from the capture field.
*If the Board WP slips*, Phases 1–4 are still the Desk, with four lenses and capture deferred.

**Phase 6 — The Folio Desk. (M)**
Scope pop-up; `GraphCanvas` as the Map lens with bead = select; Folio Browser sections (`BoundingsPanel`, Projects, Boards, Views); Context body for the Folio. `Overview` kept or folded in, by Bryce's call.
*Cut first:* the whole phase. It is the least asked-for part.

**Later — Flow.** A sixth lens; and on the Board, a link between two Notes can be given a meaning that is written as `next:` / `requires:`.

**If it all runs long,** the order of sacrifice is: Phase 6 → Peek → the Outliner lens → drag-to-part → editing text in the panel (read-only excerpt instead). Phases 1 and 2 are the design; everything else is reach.

**Docs each phase touches:** `docs/ARCHITECTURE.md` (the `desk` feature, the Shell's Layout branch), `docs/03-GLOSSARY-AND-NAMING.md` (Desk, Page, Board), `docs/CHANGELOG.md`, a `WP-5.12-desk.md` spec, and the QA rows in `docs/qa/stage-5.md`.

## 19. The mockup: what was looked at, and what was not

`desk-mockup.html` is one file, no requests, AML's token values declared on `:root` (Paper) and `[data-mode="ink"]`, following the OS until the top bar's *Auto / Paper / Ink* button is pressed. Sample content is *The Salt Road*: three parts, nine documents, three Threads, seven story-bible Notes, one Board with two frames, five ideas and seven links.

**Looked at, rendered, and corrected** (viewport emulated; captures are 800px wide, so fine type was checked by measurement rather than by eye):

- 1440×900 Paper and Ink, 1280×800 Paper, 1920×1080 Paper — all five lenses at 1280 and 1440.
- Lens switching by click and by key; the selection carrying across all five; the column/row tint in Appearances.
- Context bodies: document, story-bible Note, Thread, idea, several, nothing.
- Capture: Return adds; Tab adds linked; from the Corkboard it adds to the Board and says so; the Board pans to a card that lands out of view.
- *Make a Note* from an idea: the card becomes a document card in place, the Binder gains a row, links are kept.
- Peek; ⌘↩ to the Page and the Page's own top bar and trail; *Day one* and the first two ideas on it.
- No console errors; no truncated controls at 1280 (one part name ellipsises in the Browser, as intended).

**Fixed after seeing it:** an arrow that ran through a card; a *+ Card* placeholder that took a whole row to itself; lens controls that sat over the Context panel instead of the centre; cards showing through beside the capture field (now a fade); a linked card landing under the Context panel; the first card of an empty Board landing below the fold; a Threads sample with no gap to show.

**Not verified:**

- **Type-ahead capture with a real keyboard.** The focus moves on the first key (checked); whether that first character lands in the field was not observable through the automation. In WebKit and Chromium it does; treat as untested.
- Dragging a Board card was exercised by pointer and works; panning by drag was not. **Dragging from the Browser onto the canvas, and an idea onto a part, are not implemented** in the mockup at all — they are described, not shown. Marquee selection, in-place card editing and ⌘L are likewise described only.
- **Arrow-key selection on the Board** in the mockup walks the cards in file order, not by direction.
- **Windows.** Only the Mac title bar is drawn. Ink was checked for legibility, not measured for contrast; every text colour used is one `pnpm contrast` already covers, on surfaces it already covers, with one exception — text on the four mark tones at 13px, which WP-3.11 holds to 4.5:1 for `--aml-text` but which the Board would be the first thing to use for whole cards.
- **Real density.** Nine documents is a small book. Forty documents in the Browser, sixty cards on a Board and a 30-column Appearances grid were reasoned about (scrolling, *Columns: Parts*), not drawn.
- **The Source Serif face** is not embedded, so the mockup's reading text falls back to Times.

## 20. Questions only Bryce can answer

1. **Does ⇧⌘L mean planning ⇄ writing to you?** Today "Desk" is only "the Browser is pinned". This gives the word a much bigger job, and the glossary entry changes.
2. **"Board" beside "Corkboard".** The glossary says the Corkboard is never called a board, and the lens control would show the two words next to each other. Keep *Board*, or call the freeform one something else?
3. **One capture destination.** Is "every thought becomes an idea on the Board" right, or do you want a line to be able to go straight to a document or to today's Daily from the same field?
4. **How much writing in the panel?** Is a compact editor in the Context panel welcome, or would you rather the Desk never showed prose and always handed over to the Page?
5. **Arrows select, ⌥-arrows nudge** — acceptable on the Board, given the diagram editor just learned to nudge with plain arrows?
6. **Where a Project's Boards live.** `<Project>/boards/` is proposed; it is a new reserved folder name.
7. **The Overview.** Keep it as home for good, or let the Folio Desk take its place once that exists?
8. **The game.** For the Godot project, is the Board enough until Flow exists, or is a Flow lens (quests and branches from properties) the thing you are actually waiting for — in which case it should come before the Folio Desk?
