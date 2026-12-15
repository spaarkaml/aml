# WP-5.9 — The story bible
**Stage:** 5 · **Depends on:** 3.3, 5.1, 5.10, 7.6 · **ADRs:** 004, 011, 013 · **Sessions:** 2

## Goal
Keep the people, places, factions and things of a story as notes beside the manuscript, and
have the manuscript tell you where each of them turns up — without tagging a single scene.
Open **Appearances** and see every character against every chapter: who is on stage when, who
has not been seen since chapter nine, and which chapter has nobody in it you have a note for.

## Scope
- **In:** one command that gives a Project a story bible (a folder, four Types with their
  Templates, a View per Type); the bible kept out of the Binder, the Corkboard and the word
  count; an **Appearances** screen computed from the manuscript's own text; creating a bible
  note from that screen.
- **Out (explicitly):** an *Appears in* section in the Context panel; relationships between
  characters (the diagram editor draws those); tracking a character's state from scene to
  scene; matching pronouns or anything that is not a name.

## Design

### Nothing is seeded
A Folio has no story bible until you ask for one (as it has no Types until a note or a
Template declares one — WP-3.3). **Add a Story Bible** on a Project does four things, each of
which leaves alone anything already there:

1. Creates the folder `bible/` in the Project and records it in the manifest.
2. Writes the Templates `character`, `place`, `faction` and `item` into `_templates/`, if no
   Template of that name exists.
3. Gives those four Types a colour and an icon in `.aml/types.yaml`, if they have none.
4. Creates a View per Type — *Cast*, *Places*, *Factions*, *Items* — scoped to this Project's
   bible, with the Type's own fields as columns (WP-7.6).

### Data
**`project.aml.yaml`** gains one line:

```yaml
bible: "bible"
```

The Project-relative folder that holds the bible. It is a line in the manifest rather than a
reserved folder name because a folder is only a story bible if the Project says so: a Project
that already has a folder called `bible` full of chapters is not silently emptied out of its
own Binder. The Binder walk skips that folder, so bible notes are not documents — they are not
on the Corkboard, not in the word count, and not in a compile.

**Bible notes** are ordinary notes of an ordinary Type, in `bible/<type>/`:

```markdown
---
type: character
aliases: [Annie, Ms Kovacs]
role: protagonist
wants:
obstacle:
arc:
---

# Anna Kovacs
```

The Templates carry these fields: character — `aliases`, `role`, `wants`, `obstacle`, `arc`;
place — `aliases`, `kind`, `region`; faction — `aliases`, `kind`, `leader`; item — `aliases`,
`owner`, `significance`. They are files in `_templates/` and yours to change; a Type you add
yourself (a `theme`, a `creature`) joins the bible by living in its folder.

### Appearances are read, not recorded
A bible note **appears** in a document when the document's text names it: its title, its file
name or one of its `aliases`, as a whole word, case-sensitively. A `[[link]]` to the note
names it too, so links count without a second rule.

This is deliberate. Nobody links a character's name every time it occurs in prose, and a
`characters:` list on every scene is bookkeeping that goes stale the first time a scene is
rewritten. The manuscript already says who is in it.

It is also why `aliases` matters: *Anna*, *Annie* and *Ms Kovacs* are one person only if the
note says so. A name that is also a word — *Will*, *Rose*, *May* — matches only when
capitalised, which catches most of the prose and not all of it; the count is a guide to
where to look, not a concordance.

### IPC (`commands/project.rs`)
- `project_bible_create(path) -> Project` — the four steps above.
- `project_appearances(path) -> Appearances` —
  `{ rows: [{ path, title, type, documents: [{ path, count }] }] }`: for every note under the
  bible folder, the Binder documents that name it and how often. One pass: each document is
  read once and matched against one compiled alternation of every name.

`Project` gains `bible: Option<String>` (the Folio-relative bible folder).

### UI — the Appearances screen
A tab on the Project screen, shown when the Project has a bible; when it has none, the
Dashboard offers **Add a Story Bible**.

- **Columns** are the top level of the Binder, exactly as on the Threads screen (WP-5.10): a
  part is one column, summing its documents.
- **Rows** are the bible's notes, under a heading per Type, most-seen first.
- **A cell** is a dot when the note appears in that column, heavier the more often; its
  tooltip gives the figure. An empty cell is empty.
- **A row's summary** reads *in 12 of 24 · last seen in 19 The Crossing*, and a note that
  appears nowhere says so.
- Clicking a row's name opens the note; clicking a column's header opens that document (or
  the part's first).
- **+ Character**, **+ Place** and the rest create a note of that Type in `bible/<type>/`
  from its Template, named in place, and open it.

### Edge cases
- Names are matched in the body only: a document's own front matter does not count.
- Two bible notes sharing a name or alias both match; that is the user's to resolve.
- Names shorter than two characters are ignored.
- A Project with no documents shows the bible's notes with no columns.
- Regex metacharacters in a name (`St. Mary's (old)`) are escaped.

**Dependencies:** none added (`regex` is already in the tree).

## As built
- The screen is `AppearancesScreen.tsx` beside the pure `appearances.ts`, for the same
  case-insensitive reason the Threads screen is `ThreadsScreen.tsx`.
- A column's header is its name (a part's, or a top-level document's), cut short with the
  full name as its tooltip; a part's column opens the part's first document.
- A second Project's Views are named for it (*Cast — Other Book*), so two story bibles in one
  Folio do not produce two Views called *Cast*.
- A Type with no Template still makes a typed note: the note is created empty and `type:` is
  set on it afterwards.
- The palette has *Project: Story Bible and Appearances*, which opens the bible and makes one
  the first time; the Dashboard's button is **Add a Story Bible** until there is one and
  **Appearances** after.
- Each starting Type is given an icon in `.aml/types.yaml` if it has none; the colour is the
  one every Type gets from its id, so nothing is written for it.

## Acceptance criteria
- [x] Adding a story bible writes the manifest line, the four Templates and four Views, and
      running it twice changes nothing the second time.
- [x] Notes under the bible folder are not in the Binder, the Corkboard or the word count.
- [x] A document naming a character by title, by alias and by link counts all three; a
      lower-case word that merely matches a name does not.
- [x] The manifest's `bible:` line round-trips, and a Project without one behaves as before.
- [x] E2E: add a bible, create a character with an alias, and see it appear against the
      chapters that name it; *Cast* opens as a View with the character in it.
- [ ] **Gate 5:** `docs/qa/stage-5.md` (new rows).

## Tests
- Unit (Rust): manifest `bible`; the Binder walk skipping it; name matching (title, stem,
  alias, link, case, word boundary, escaping); idempotent creation.
- Unit (TS): folding per-document counts into columns; the row summary.
- E2E: `e2e/bible.spec.ts`.

## Docs to update
ARCHITECTURE.md § Projects, CHANGELOG, plan row 5.9, glossary (**Story bible**,
**Appearances** — proposed), `docs/qa/stage-5.md`, CLAUDE.md.
