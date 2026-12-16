# WP-7.7 — The Whiteboard: a freeform canvas of ideas, cards and links
**Stage:** 7 · **Depends on:** 7.1, 5.1, 5.11 · **ADRs:** 001, 004, 011, 013 · **Sessions:** 2

## Why
"Visual brainstorming is really important to me. I want to be able to add ideas, link them,
add concepts… I don't just want to be writing, I want to be plotting ideas visually" (Bryce,
2026-12-16). The diagram editor (WP-7.1, refined in WP-5.11) is the right engine in the wrong
place: a modal that belongs to one note, with a page that has edges and a Save button. A
**Whiteboard** is that engine as a place of its own: a file in the Project, an open canvas,
saved as you go, whose cards can be the Project's own Notes.

## What it is
- **A Whiteboard is one `.svg` file** in `<Project>/whiteboards/`, named as you named it. Like
  a diagram it is a complete picture that opens anywhere, and it carries its own model in
  `<metadata id="aml-diagram">`, one item per line. Bryce agreed to Whiteboards being `.svg`
  files in the Folio on 2026-12-16.
- **An idea** is a card that exists only on the Whiteboard: text on one of the four highlight
  tones or neutral. It is the default thing a double-click, or typing, makes.
- **A Note's card** is a card that stands for a Note in the Project: a document shows its
  status, title and synopsis; a story-bible Note shows its Type's icon and name. What it shows
  is read from the Note while AML is open and **baked into the picture when the file is
  saved**, so the `.svg` is legible in a browser, but the Note is the truth.
- **Links** are the diagram's links (ten kinds, a label); **frames** are the diagram's
  groupings under the name the Whiteboard uses for them. Every existing shape stays available
  under a *Shapes* menu, so a Whiteboard can hold a genogram too.
- **The canvas has no page.** A dot grid in every direction; the saved file's bounds are the
  content's bounds plus a margin, computed the same way every time so saving twice changes
  nothing.
- **It saves itself**: a short pause after a change, and on leaving. Undo is the diagram's
  per-gesture history for the session.

## Format (an extension of `aml-diagram 1`, not a new version)
- Node kind `idea`. A reader that does not know it draws a `note`, as the forgiving reader
  already does for any unknown kind.
- A node may carry `ref="<path relative to the Project folder>"`. With a `ref`, `label` and a
  new `sub` (the synopsis as baked) are what was true at the last save; without AML, that is
  what the picture shows.
- The record that marks a file as a Whiteboard rather than a note's diagram: `board 1` on the
  line after the header. Nothing else differs, so a diagram can be promoted later.
- 0.6.1 opens a Whiteboard file as a diagram with plain cards: nothing is lost unless it is
  re-saved there.

## Storage and the hard rules
- New Rust module `whiteboards.rs` and commands: list a Project's Whiteboards (name, path,
  mtime), read one (text and mtime), write one **atomically and only if the file's mtime is
  the one the caller holds** (else the caller reloads), create with a free name, rename, and
  move to the OS Trash. Every path is checked to be `<Project>/whiteboards/<name>.svg` inside
  the Folio; nothing else can be written through them. No file access from the webview.
- `whiteboards/` is a reserved folder in a Project, like `bible/`: it is not a part in the
  Binder, has no cards on the Corkboard and nothing in the word count or a compile. Nothing is
  made until the first Whiteboard is.
- **Renames follow.** When a Note in the Project is renamed or moved, the `ref`s that name it
  are rewritten in that Project's Whiteboards (in Rust, atomically; reached from the same
  `renameFollowers` path the manifest uses). A `ref` that no longer resolves is not an error:
  the card keeps its baked text and says the Note is missing.
- A change to the file from outside (sync) reloads the Whiteboard if it has nothing unsaved;
  if it has, the mtime guard refuses the write and the user is told once, with *Reload* and
  *Keep mine*. Syncthing conflict copies of a Whiteboard stay hidden as all conflict copies
  are; resolving them is not in this work package.
- The camera (pan, zoom) per Whiteboard is per device and never enters the file.
- **ADR-004:** a Whiteboard is the user's content, a plain file, one item per line —
  the same footing as a diagram in `assets/`. The reserved folder name is the only addition,
  recorded in the glossary's list of reserved names; no ADR text changes.

## The feature (`src/features/whiteboard/`)
- `store.ts`: the open Whiteboard (path, model, mtime, dirty), autosave, undo, and the acts
  the Desk will call: `addIdea(text, at?, linkedFrom?)`, `placeNote(path, at?)`,
  `makeNote(ideaId, destination)`, `select(ids)`, `selection`.
- `WhiteboardStage.tsx`: the diagram's stage and body (`DiagramStage`, `DiagramBody`,
  `history.ts`, `selection.ts`, `shapes.ts`) in a mode with no page, reused not copied. Where
  the diagram modules need a seam (no page rect, the dot grid, a Note card's drawing, the
  live text for a `ref`), the seam goes in the diagram modules with the diagram's behaviour
  unchanged and its tests still passing.
- Gestures: double-click empty canvas makes an idea and edits it; Return in an idea finishes
  it and starts the next one below; Tab finishes it and starts one linked from it; dragging
  from a card's edge handle draws a link, onto empty canvas makes a linked idea there. Arrows
  move the selection to the nearest card in that direction; ⌥-arrows nudge (the note-owned
  diagram editor keeps plain arrows). Everything else is the diagram's: marquee, ⌘D, ⌘A, ⌘Z,
  Space-drag, pinch.
- **Make a Note** from an idea: the first line is the title, the rest the synopsis; the Note
  is made by the ordinary create command at the destination given (a part, the Project's top
  level, or a story-bible Type's folder through its Template); the card stays where it is and
  gains the `ref`. One undo puts the idea back (the Note stays; undo never deletes a file).
- **Until the Desk has its lens (WP-5.12 phase 5)** a Whiteboard opens as a screen of its own:
  *New Whiteboard* and *Open Whiteboard: …* in the palette for the Project you are in, a place
  in `navigation/screens.ts` like a View, closed by Escape and by Back.

**Dependencies:** none added.

## Glossary (Whiteboard has Bryce's yes; the others are proposed here)
- **Whiteboard** — a freeform canvas of ideas, Note cards, links and frames, kept as one
  `.svg` in a Project's `whiteboards/` folder. Not called a board (that word stays unused, so
  the Corkboard is never confused with it), a canvas or a map.
- **Idea** *(proposed)* — a card on a Whiteboard that is not a Note. Not called a sticky, a
  note (a Note is a file) or a node.
- **Frame** *(proposed)* — a named region of a Whiteboard that moves with what stands in it.

## Acceptance criteria
- [ ] *New Whiteboard* in a Project asks for a name in place and opens an empty canvas;
      `whiteboards/<name>.svg` exists after the first idea, and not before.
- [ ] Type, Return, type, Tab, type: three ideas, the third linked from the second, never
      touching the mouse; the file on disk has them a moment later with no Save pressed.
- [ ] Saving an unchanged Whiteboard writes byte-identical text (unit test); a Whiteboard file
      round-trips save → parse → save (unit test); every diagram test still passes.
- [ ] A document placed on a Whiteboard shows its title, synopsis and status, and follows a
      change to them; the saved `.svg` shows the same text when opened outside AML.
- [ ] Renaming that document keeps its card (Rust test on the rewrite; e2e on the flow). A
      `ref` to a Note that is gone shows as missing and does not break the Whiteboard.
- [ ] *Make a Note* turns an idea into a document in the chosen part; its card keeps its
      place and links.
- [ ] `whiteboards/` does not appear as a part in the Binder or on the Corkboard, and adds
      nothing to the Project's words (Rust test).
- [ ] A write against a stale mtime is refused and nothing on disk changes (Rust test).
- [ ] The paths the commands accept cannot leave `<Project>/whiteboards/` (Rust test).
- [ ] `pnpm check` green; `pnpm e2e` green (`e2e/whiteboard.spec.ts`).
- [ ] **Gate 7:** rows added to `docs/qa/stage-7.md`.

## As built (2026-12-16)
As above, then moved inside the Desk the same day (WP-5.12 A): the Whiteboard is a Lens, not a
screen; its name, *New*, rename and Move to Trash are one menu in the path bar; and an idea, a
link or a Frame is described in the Context panel. With nothing selected, typing goes to the
Desk's capture field; with a card selected it starts an idea under that card. Trackpad
gestures and Windows are for `docs/qa/stage-7.md` §27–§34.

## Not in this work package
The Desk's lens, capture field and drag from the Browser (WP-5.12 phase 5); a Folio-level
Whiteboard; giving a link between two Notes a meaning (`next:`, `requires:`, a `[[Link]]`) —
that is Flow; Whiteboard links in the link graph or Backlinks; images and freehand; resolving
a Whiteboard's sync conflict copies; promoting a note's diagram to a Whiteboard.
