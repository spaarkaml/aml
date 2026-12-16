# AML 0.6.1: where features overlap

Read-only audit, 2026-12-16. **Method:** I read the code only and did not run the app. Paths are relative to the repository root. Every `path:line` was opened and checked. Anything I worked out but did not confirm is marked *(inferred)*.

**Count:** 20 overlaps: **3 High, 7 Medium, 10 Low**. There are also 7 gaps, where one feature stops at its own edge.

---

## 1. What the app has today

Each entry gives: **what it does for you** · **how you get there** · **where its data lives**.

### Organising notes
- **Folio tree** (Browser → Folio): folders and notes as they are on disk · ⇧⌘E, the *Folio* tab · the folder itself.
- **Bounding**: a group you pick by hand; a note can be in many · Browser → Boundings, Overview tiles, *Add to Bounding: …* in the palette, the floating Bounding prompt on a note · `.aml/boundings.yaml`.
- **Project**: a folder that is a book, with an order, compile exclusions and a goal · Overview *New Project…*, *Make this a Project* on a folder · `project.aml.yaml`, which holds only the order, `exclude:`, `threads:`, `bible:`, title, target and deadline.
- **Binder**: the Project's parts and documents in reading order · it replaces the Folio tree while you are "in" a Project (`app/shell/LeftPanel.tsx:80-86`) · the manifest's order laid over the folder.
- **Tags**: `#tag` in the text, or `tags:` · Browser → Search → Tags, clicking a chip in a note · in the note; the index lists them.
- **Note Type**: what kind of note this is (`type:`) · the picker in Properties, Settings → Note types · the note's front matter; colour and icon in `.aml/types.yaml`; the fields come from `_templates/`.
- **Label / Status**: free-text fields on a card · Corkboard chips, the Context panel's Project section, Properties, a View cell · the note's front matter.
- **Thread** and **Lane**: the plot strands a document moves forward · Threads screen (⇧⌘T), the card menu, the Context panel · `threads:` in the note; the lane order in the manifest.
- **Story bible**: characters, places, factions and items · *Add a Story Bible* (Binder, Dashboard, ⇧⌘A) · the `bible/` folder that the manifest names.

### Finding things
- **Quick Open** (⌘O): jump to a note by its title, alias or heading · held in memory from the index.
- **Search** (⇧⌘F, Browser → Search): full-text search with a query language, and *Replace in this note* · derived from the index.
- **View**: a saved search shown as a table, with editable cells · Overview, the palette (*Open View: …*), *Save as View* in Search · `.aml/views/<id>.yaml`.
- **Command palette** (⌘K): every command, plus *Open Project / Open View / New X Note* · `aml.keymap` per device.

### Navigating, and the places you can be
- **Tabs**, **Back/Forward** (⌘[ ⌘]), and the **path bar** (`Home › folder › note`) · per device.
- **Overview** (⇧⌘H, *Home*): Capture, This week, Boundings, Projects, Views, Recent, a small graph · put together from the other features' stores.
- **Project screen** (`features/project/ProjectScreen.tsx`): Dashboard / Corkboard / Threads / Appearances tabs over the page · the screen it shows is remembered per device.
- **Screens as places** (`features/navigation/screens.ts`): Back returns to a Project screen or a View, and Escape closes it.
- **Graph** (⇧⌘G full screen; a corner in the Context panel; a card on the Overview): every link in the Folio, clustered by Bounding · derived from the index.

### Planning structure (in a Project)
- **Dashboard**: the totals, the Project goal, words by part, documents by status · the top-bar Project chip, the Binder's title, *Project: Dashboard*.
- **Corkboard** (⇧⌘C): one card per document, grouped by part; edit the synopsis, label and status on the card; drag to reorder · the note's front matter.
- **Threads** (⇧⌘T): lanes by part, with presence and the longest gap.
- **Appearances** (⇧⌘A): each bible note against every document, read from the text itself.
- **Project section in the Context panel**: where this document sits, plus its synopsis, status, label, threads and who is named in it.
- **Split at Cursor** (⇧⌘K) and **Turn List into Notes**: turn text into documents.

### Thinking visually
- **Diagram editor**: right-click → *Insert diagram*, or `/diagram` · an `.svg` in the note's `assets/` folder that carries its own model.
- **Graph**: see above.

### Capturing
- **Capture** (top of the Overview): one line added to today's Daily note.
- **Daily note** (⇧⌘D, the week strip in the Browser tray, the Overview's week).
- **New Note** (⌘N), **+ Note** in the Browser, a **template command** in the palette, Quick Open's *Create note*, and the `[[` picker's *link to new note* (CHANGELOG.md:412, 438).
- **+ Card / + Document / + Part / + Character / a new row in a View**: name first, made in place.

### Tracking progress
- **Status-bar word count**, which opens **Statistics**: words, characters, sentences, readability, and words by heading.
- **Goals section** (Context panel): today's tally, a streak, the note's `target_words` and `deadline`. The daily goal itself is set in Settings (`goals.daily` in `.aml/config.yaml`).
- **Status-bar goal ring**: today's words against the daily goal.
- **Project goal**: Dashboard only, held in the manifest.
- Word counts also appear on Binder rows, Corkboard part headings, the Dashboard, a View's *words* column, and the graph's hover card.

### Protecting work and syncing
- **Snapshots** and **History** (click *Saved*): `.aml/snapshots/`.
- **Conflicts** (status-bar chip, a banner on the note): `.sync-conflict` copies.
- **NAS sync** sheet, sync banner, status-bar state: Syncthing config plus `aml-shares.json` (per device).
- **Updates** (the version in the status bar).

### Settings and the window
- **Settings** (⌘,), **Appearance** (⌥⌘,), **Keyboard Shortcuts** (⌘/).
- **Layout** Desk/Page (⇧⌘L): today "Desk" only means the Browser is pinned (`features/layout/store.ts:40-49`).
- **Focus / Typewriter / Zen**.

---

## 2. The overlaps

### HIGH

#### H1. Two word counters that give different answers
**Conclusion:** the word count the status bar, Statistics and Goals show is not the count the Binder, Corkboard, Dashboard, Project goal, Views and graph show. This is the exact situation WP-3.7 said must never happen: *"Two counters with different opinions would be worse than either being wrong"* (CHANGELOG.md:287).
- **Evidence:**
  - The editor counts real words. It skips front matter, code and comments, and does not count markup (`src/lib/wordcount.ts:7-14`).
  - The index counts anything between spaces on every line outside code fences (`src-tauri/src/index/extract.rs:324`: `line.split_whitespace().count()`). So `-` list markers, `#` heading marks, `>` quote marks, table pipes and HTML comments all count as words.
  - Surfaces that use the index's count: Binder rows (`features/project/BinderPanel.tsx:290`), the Corkboard's part totals, the Dashboard figures and Project goal (`features/project/Dashboard.tsx:42-47, 61`), a View's `words` column (`features/views/view.ts:10`), and the graph's hover card (`features/graph/GraphCanvas.tsx:660`).
- **How they differ:** they don't, on purpose. It is one idea written twice.
- **Cost:** a chapter can say 2,000 words in the status bar and a different number on its card. The book's progress towards its target is measured with the looser counter, while the daily goal uses the strict one. *(The size of the gap is inferred. On list-heavy or heavily headed notes it will be visible.)*
- **Recommendation:** **merge.** Give Rust the same rules as `wordcount.ts`, add a test that runs both over the same text, and keep one definition.

#### H2. The same fields shown and edited two or three times in one Context panel
**Conclusion:** for a document in a Project, the Context panel shows `synopsis`, `status`, `label` and `threads` twice: in the Project section and again in Properties. It also shows `target_words` and `deadline` twice: in Goals and again in Properties. Properties can be showing an old value, and leaving it can put that old value back.
- **Evidence:**
  - `app/shell/ContextPanel.tsx:19-32` mounts Project, Properties and Goals one after another.
  - The Project section's fields are at `features/context/ProjectSection.tsx:249-253, 255-272`.
  - Properties hides only `type` (`features/properties/PropertiesPanel.tsx:104-105`). Everything else is listed again.
  - Goals edits `target_words`/`deadline` with a number field and a date picker (`features/goals/GoalsSection.tsx:110-145`). Properties shows the same two keys as plain text boxes.
  - Properties inputs are uncontrolled: `defaultValue={display(f)}` on a row keyed only by `f.key` (`PropertiesPanel.tsx:107, 118-126`). When the Project section or Goals changes a value, the Properties box keeps the old text. If you then click into it and away, the blur test at `:123-125` finds a difference and writes the old value back. *(Inferred from the code, not reproduced. Goals avoids this by keying its inputs on the value, `GoalsSection.tsx:120`.)*
  - All three save the same way (`properties/edit.ts:17`), so what is on disk is consistent. The trouble is the display.
- **The same fields have more editors outside the panel:**
  - the Corkboard card (`Corkboard.tsx:322-330`, through the Rust command `project_card_write`)
  - a View cell (`views/store.ts:195-202`)
  - the Threads card menu (`project/store.ts:216-222`)

  Threads and Views save the open note before they write (`:219`, `views/store.ts:200-201`). The Corkboard card write does not (`project/store.ts:196-207`). *(Inferred risk: you could get a conflict banner if you edit the open note's card within the one-second autosave window.)*
- **How they differ:** each is easier to use than plain YAML for its own field. None of that is a reason to show a field twice.
- **Cost:** a long panel that repeats itself, two kinds of control for one date, and a box that can quietly undo an edit made a moment earlier.
- **Recommendation:** **make Properties the "everything else" list.** It should hide every key that another section in the panel owns: `type`, `synopsis`, `status`, `label`, `threads`, `target_words`, `deadline`. The YAML view still shows them all. Key the Properties inputs on their value. Have the Corkboard save the open note first, as Threads and Views already do.

#### H3. Boundings, Projects and Tags group notes three ways, and the graph believes only one of them
**Conclusion:** you can group work by Bounding (hand-picked, kept in `.aml/`), by Project (a folder), by Tag (in the note) or by folder. The graph and its Overview card cluster by **Bounding only**. Meanwhile the Bounding prompt has deliberately stopped asking about Project notes. Together that means a whole novel draws as loose "In no Bounding" rings on the map.
- **Evidence:**
  - The Bounding prompt treats a Project, a Daily folder or `_templates/` as a home, and does not ask about notes there (`features/boundings/BoundingPrompt.tsx:28-33, 63-69`).
  - The graph's clusters are Boundings only (`src-tauri/src/index/graph.rs:8-9, 204-220`), and the key labels everything else *In no Bounding* (`features/graph/GraphScreen.tsx:192-202`).
  - Search has both `tag:` and `bounding:` (CHANGELOG.md:398).
  - The Overview lists Boundings and Projects as two separate sets of tiles (`features/overview/Overview.tsx:74-136`).
- **How they differ:** a Project has an order and a compile. A Bounding is many-to-many and lives outside the notes. A tag is many-to-many and lives inside the note. A Bounding and a tag do the same job. The glossary gives no rule for when to use which.
- **Cost:** every grouping decision is made twice ("do I tag it, or put it in a Bounding?"). The map, the one picture of the whole Folio, contradicts the prompt that told you a Project was enough.
- **Recommendation:**
  - **Make the graph cluster by Project first, then by Bounding** (a note's Project wins).
  - **Give Boundings one stated job: grouping across Projects and loose notes** (e.g. "Academic", "Game"), and say in the glossary that a tag is for topics inside the text.
  - If you would rather keep fewer concepts, **remove Boundings in favour of tags plus Projects.** The graph could cluster by top-level tag instead. This is the bigger cut. It needs a superseding ADR for ADR-011.

### MEDIUM

#### M1. A note's goal and a book's goal do not know about each other
**Conclusion:** `target_words`/`deadline` on a note (Goals, front matter) and `target`/`deadline` on a Project (Dashboard, manifest) are two goal systems that never meet.
- **Evidence:**
  - Note goal: `features/goals/GoalsSection.tsx:29-49` and `goals.ts:13-14`.
  - Project goal: `features/project/Dashboard.tsx:32-36, 200-253`.
  - The status bar shows only the daily ring (`app/shell/StatusBar.tsx:71-82`).
  - The Goals section never mentions the Project, and the Dashboard does not add up its chapters' targets.
- **How they differ:** the scale (chapter or book). You can tell which is which, but there is no path between them.
- **Cost:** writing a chapter, you cannot see the book's pace. Chapter targets do not add up to anything.
- **Recommendation:** **make one a view of the other.** In a Project document, the Goals section shows the Project goal above the chapter's. The Dashboard shows "chapters with a target: n, on pace: m". Keep the two stores as they are.

#### M2. Two trees for the same folder, and "being in a Project" hides the rest
**Conclusion:** entering a Project swaps the Folio tree for the Binder. That hides the Daily week tray, the story bible's folder, and any note outside the book. Commands that "show it in the Browser" quietly land in the Binder.
- **Evidence:**
  - `LeftPanel.tsx:80-86` replaces the whole Folio view, including the `DailyPanel` footer from `:25-31`.
  - The bible folder is kept out of the Binder (ARCHITECTURE.md:184; `BinderPanel.tsx:59`).
  - *Show Daily Notes* (`features/daily/store.ts:57-60`), *Reveal Note in Browser* and *Rename Note* (`app/commands.ts:165-179, 201-212`) all set the `folio` view, which shows the Binder while you are in a Project.
  - The way out is the Binder's *‹ Folio* button (`BinderPanel.tsx:112-121`) or *Project: Back to the whole Folio*.
- **How they differ:** the Binder adds order and the compile tick. That is real.
- **Cost:** a mode you forget you are in. "Where did today's note go?" Characters cannot be reached from the Browser.
- **Recommendation:** **make the Binder a section rather than a replacement.** In a Project the Browser shows the Binder, then the Story bible, then a collapsed "Folio" tree, with the week tray kept underneath. This is what the Desk plan proposes for the Desk; do it on the Page too.

#### M3. Three different rules for making and naming a note
**Conclusion:** depending on where you click, a new note is:
- **named first and not opened:** Corkboard *+ Card*, Appearances *+ Character*, Threads, and the Binder while a screen is up;
- **named first and then opened:** the Binder while the editor is up;
- **made as `Untitled`, opened, then renamed in the Browser:** ⌘N outside a Project screen, *+ Note* in the Folio tree, template commands;
- **renamed later from its `#` heading:** `Untitled` notes, through autoTitle.
- **Evidence:**
  - `features/folio/store.ts:182-208` (`Untitled` and a rename field).
  - `features/templates/store.ts:55-70` (makes "Character.md" beside the open note, opens it, starts a rename).
  - `features/project/BinderPanel.tsx:90-103` (the Binder's two behaviours, chosen by whether a screen is up).
  - `app/ui/InlineField.tsx:35-37` (the house rule: leaving the field commits the name).
  - The View's new-row field breaks that rule: leaving it **throws the name away** (`features/views/ViewScreen.tsx:223`) and it is not an `InlineField`.
- **Cost:** the same gesture behaves differently on each screen. A name typed in a View is lost on a click away, when the same click keeps it everywhere else.
- **Recommendation:** **one rule: name first, everywhere.**
  - ⌘N and *+ Note* show an inline name field in the Browser, or at the caret's folder.
  - Template commands ask for the name before they make the file.
  - The View row uses `InlineField`.
  - Keep autoTitle only for notes made without a name (Quick Open, `[[`).

#### M4. A character can be made in three places, and one of them misses the story bible
**Conclusion:** there are three ways to make a character:
- Appearances *+ Character* → `bible/character/Name.md` (`project/store.ts:258-268`);
- the Cast View's *+ Character* → the typed subfolder if it exists (`views/view.ts:122-132`, `views/store.ts:168-185`);
- the palette's *New Character Note* → `Character.md` **beside whatever note is open** (`templates/store.ts:55-70`).

The third often lands in the manuscript. There Appearances does not count it (it reads only `bible/`), the seeded Cast View does not list it (its query is `type:character path:"…/bible"`, `src-tauri/src/bible.rs:253`), and the Bounding prompt does not ask about it.
- **Cost:** a character that exists but never appears.
- **Recommendation:** **when a template's Type is one the story bible seeded, and the open note is in a Project with a bible, *New Character Note* goes to the bible**, the same as Appearances. Otherwise it asks where. Keep Appearances' and the View's buttons, since they already agree.

#### M5. "Where is this character named?" is answered twice in the same panel, by different rules
**Conclusion:** for a bible note, the Context panel's Project section lists *Named in N of M documents*. The Backlinks section's *unlinked mentions*, a few centimetres below, lists a different set.
- **Evidence:**
  - Appearances: whole words, **case-sensitive**, linked mentions **included**, **synopses included**, Binder documents only (`src-tauri/src/bible.rs:5-6, 211-215`).
  - Unlinked mentions: **case-insensitive**, links **excluded**, the whole Folio (`src-tauri/src/index/backlinks.rs:83-85, 242-282`).
  - Both appear in `ContextPanel.tsx:19-36`.
- **How they differ:** one is for the manuscript and one is for turning mentions into links. That is a real difference, but nothing on screen says so.
- **Cost:** two counts for "Mara" that disagree, with no explanation.
- **Recommendation:** **give each a stated job on screen.** Label the Backlinks list "Mentions to link" and the Project one "Named in the manuscript". Make Appearances' case rule the one used for bible notes in unlinked mentions too, or say why it differs.

#### M6. Too many ways to classify, each with its own colour
**Conclusion:** a document can carry a Type, a Label, a Status, Tags, Threads and a Bounding. Each colours things its own way:
- Type colour (`.aml/types.yaml`), on Browser badges;
- Bounding colour (`.aml/boundings.yaml`), in the graph;
- Status/Label colours from a hash (`project.ts colourScale`), on the Corkboard and Dashboard;
- Thread colours from lane order;
- highlight tones.

Label in particular has no job that Type or Tags do not already do. Corkboard's *Colour by* offers Status, Label, None and not Type (`features/project/Corkboard.tsx:13-17`).
- **Cost:** the same note is teal in the graph, orange on the Corkboard and purple in the Browser. "Is a POV chapter a Label or a Type?" has no answer.
- **Recommendation:**
  - **Add Type to the Corkboard's *Colour by*, and drop Label** (from the card, the Context section and the Dashboard). Keep it only as an ordinary property anyone can add or show in a View. Scrivener's Label is what Type already is.
  - Use one colour per Type everywhere a note is drawn.

#### M7. Views and the Project screens show the same documents by different rules
**Conclusion:** a View with `path:"Book"` is a table of the book. It knows nothing of the Binder's order, the compile tick or the bible's exclusion. The Outliner, which would be the table of the book, was never built, and Views are standing in for it.
- **Evidence:**
  - Views sort only by a header you click (`views/view.ts`).
  - Their query is the search language (`ARCHITECTURE.md:198`), and `path:` takes in `bible/` too.
  - The Dashboard's *By status* list (`Dashboard.tsx:121-139`) and the Corkboard's status key are two more status summaries of the same documents.
- **Cost:** two tables of "my chapters" that disagree on order and membership, and words counted the looser way (H1).
- **Recommendation:** **make the Outliner a View with a Project scope.** Add a `project:"Book"` scope that means "the Binder's documents, in Binder order, with an *In compile* column". Make that the View a Project opens by default. This is what the Desk plan's §4 decision does; it can ship before the Desk.

### LOW

| # | Overlap | Evidence | Recommendation |
|---|---|---|---|
| L1 | **Two week strips.** The Overview's "This week" cannot page; the Browser tray can, and disappears in a Project (M2). | `overview/Overview.tsx:52-72`; `daily/DailyPanel.tsx:18-56` | Keep the tray as the one week strip. The Overview keeps Capture and links to today. |
| L2 | **A Project has two names.** The Overview tiles and *Open Project: …* use the folder name; the top bar, Binder and Dashboard use the manifest's `title`. The Dashboard's Title box renames only the title. | `src-tauri/src/project.rs:641-651`; `Overview.tsx:126`; `screens.ts:158`; `TopBar.tsx:62`; `Dashboard.tsx:218-227` | Show the title everywhere, or make the Title box rename the folder too. |
| L3 | **Many doors to the same Project screens.** In a Project with a screen up you can see Corkboard in the Binder toolbar, the Project screen tabs and the Dashboard footer all at once. The Dashboard is reached from the top-bar chip, the Binder title and the palette. | `BinderPanel.tsx:122-171`; `ProjectScreen.tsx:52-66`; `Dashboard.tsx:162-184`; `TopBar.tsx:53-64` | Drop the Binder's screen buttons and the Dashboard footer; the tabs plus ⇧⌘C/T/A are enough. The Desk plan does this. |
| L4 | **Near-duplicate commands.** *Show Outline* and *Show Backlinks* both just open the Context panel, the same as *Toggle Context Panel*. *Toggle Layout* is mostly *Pin Browser*. | `commands.ts:315-342, 378-383, 414-419`; `outline/store.ts:111`; `layout/store.ts:40-49` | Remove *Show Outline* and *Show Backlinks*, or make them scroll to and open their section. |
| L5 | **Three "where the words are" tables.** Statistics by heading, the Dashboard by part, Corkboard part totals. Different scales, two counters (H1). | `stats/StatsScreen.tsx:88-119`; `Dashboard.tsx:93-119` | Harmless once H1 is fixed. |
| L6 | **Corkboard and Threads are both card grids by part.** Threads' "no thread" lane is almost a Corkboard without editing. | `ThreadsScreen.tsx:395-433`; `Corkboard.tsx:255-330` | Keep both, since they are different questions. The Desk's shared selection is the right link between them. |
| L7 | **Three graph surfaces plus Backlinks.** Deliberate, and one component. | `ARCHITECTURE.md:241-245` | Keep. |
| L8 | **Search, Quick Open, Tags and Views.** Different jobs, joined by *Save as View* and tag chips. | `search/SearchPanel.tsx:86`; `LeftPanel.tsx:39-46` | Keep. |
| L9 | **Back does not work the same everywhere.** Back returns to the Corkboard or a View you opened a note from (`screens.ts:170-180`), but not to the Graph, which is an overlay that closes when you open a note (`GraphScreen.tsx:90`). | as cited | Make the Graph screen a Place in `screens.ts`. |
| L10 | **Recent shows up three ways.** The Overview's Recent, Quick Open's empty list, the palette's "ran lately". | CHANGELOG.md:40, 438; `Overview.tsx:184-203` | Harmless. |

---

## 3. Gaps: features that should know about each other but do not

1. **Diagram shapes are not notes.** A *Person* on a genogram is a label (`features/diagram/model.ts:14-32, 189`). It is not tied to the character's bible note, the graph does not know about it, and a rename does not reach it. Relationships drawn between characters are invisible to the graph, Backlinks and Appearances.
2. **The Overview knows Projects only by name.** Its tiles show a note count, not progress against the Project goal or status (`Overview.tsx:114-133`). The home screen never tells you how the book is going.
3. **Threads and Appearances never meet.** You cannot ask "which threads is Mara on?" (the documents that name her × their `threads:`), although both screens use the same columns (`threads.ts::columnsOf`).
4. **The Corkboard does not show who is in a card.** Appearances already counts synopses (`bible.rs:211-215`), but a card does not show its characters. The Context panel does, for the open note only.
5. **Nothing models branching, which matters for the game.** Binder order, Threads and the Corkboard all assume one line through the book. A quest graph can only be drawn as a diagram (not tied to notes) or written as `[[links]]` (no meaning attached to them).
6. **Capture is only on the Overview.** You cannot capture from a note or a Project screen without going Home. Turn List into Notes is the only way to turn captured lines into notes, and it does not know the Daily note's capture list is one.
7. **Views cannot show the Bounding, Project or Thread lanes** as columns beyond the raw `threads` property, and nothing links back from a Bounding to a View of its notes.

---

## 4. Shortlist, ranked

1. **One word counter:** make the index count words exactly as the editor does, so the book, the chapter and the daily goal agree (H1).
2. **De-duplicate the Context panel:** Properties lists only keys no other section owns, and its fields follow edits made elsewhere (H2).
3. **One grouping story:** cluster the graph by Project then Bounding, and give Boundings and tags one written job each, or retire Boundings (H3).
4. **Name first, everywhere:** ⌘N, *+ Note*, template commands and View rows all name in place with `InlineField`, and template Types belonging to the story bible go into the bible (M3, M4).
5. **The Binder becomes a section, not a swap:** in a Project the Browser shows Binder, Story bible, Folio and the week, so nothing disappears (M2).
6. **A Project-scoped View is the Outliner,** in Binder order with the compile column, and the Dashboard's status list points at it (M7).
7. **Colour by Type, retire Label,** and use one colour per Type wherever a note is drawn (M6).
8. **Join the goals:** show the Project goal beside the chapter's in the Goals section and the status bar while you are in a Project (M1).

---

## 5. The Desk plan (`docs/mockups/desk-design.md`), assessed

I formed the view above before reading the plan. Owner decisions taken as given: ⇧⌘L is Desk (planning) ⇄ Page (writing); the freeform canvas is called the **Whiteboard**; the Desk's capture field always adds an idea to the Whiteboard; the Context panel on the Desk gets a compact editor plus Peek.

### What it resolves
- **L3 (many doors):** fully. `ProjectScreen` is removed, the Binder loses its screen buttons, and the Dashboard footer goes (§13).
- **M7 (Views and the Outliner):** fully. "A View is the Outliner lens with a different query" (§4). It still needs the Project-scoped query and Binder order to be specified, which the plan does not do.
- **M2 (the Binder swap):** **on the Desk only.** The Desk Browser has Binder, Story bible, Whiteboards and Views sections (§3). The Page keeps today's swap (§13: "LeftPanel's control — Page only"), so the gap stays where you write.
- **Dashboard against the Context panel:** fully. The Dashboard becomes the panel's nothing-selected body (§6, §16.1).
- **Gap 4 (who is in a card):** partly. The selected document's "Named here" chips are in the Context panel.
- **Gap 3 (Threads × Appearances):** partly. The shared selection tints the bible row and the document column across lenses (§5), but there is still no "threads this character is on".
- **The card-write race under H2:** the plan identifies it as "the big one" (§18, Phase 2) and routes Desk edits through the editor. That fixes the Corkboard path.

### What it leaves
- **H1 (two word counters):** untouched, and made more visible. The Desk's status bar shows Project figures, from the index, where the Page shows the note's, from the editor (§3).
- **H2 (Context duplication):** on the Page, untouched. On the Desk, Properties is "collapsed" (§13), but it still repeats the Project section's fields.
- **H3 (grouping):** untouched. The Folio Desk (Phase 6, "cut first") adds Boundings as a scope for the lenses, which makes Boundings more important, not clearer. The Map lens is the Bounding-clustered graph unchanged.
- **M1 (goals), M3 (naming rules on the Page), M4 (the character template), M5 (two mention counts), M6 (Label/Type/colours):** all untouched.
- **L1, L2, L4, L9:** untouched.

### What it introduces (new overlaps)
1. **Whiteboard and Diagram are two canvases on one engine with two homes.** Diagrams live in a note's `assets/` folder, Whiteboards in `<Project>/boards/*.svg` (§17). A diagram's shapes are labels (Gap 1), but a Whiteboard card can be a Note. The same drawing tool will mean two different things.
   - *Recommendation:* decide now whether a diagram is just a Whiteboard embedded in a note. If so, let diagram shapes reference Notes the same way, so one fix closes Gap 1 too.
2. **Corkboard and Whiteboard both show a document as a card.** One is ordered, one free, and both edit the same synopsis and status. Ideas on the Whiteboard are a new kind of thing that is "not yet a Note".
   - *Recommendation:* acceptable, because they are different lenses on one selection. Hold the line the plan draws: documents are added only where order is decided.
3. **Three homes for loose ideas:** Whiteboard ideas (Desk capture), today's Daily (Overview capture, and ⌥↩ on the Folio Desk, §11), and a bulleted list (Turn List into Notes). Two fields both called "capture" will send a thought to different places.
   - *Recommendation:* give the Overview's field a different label ("Add to today's note") and keep "Capture" for the Whiteboard. Add *Send to Whiteboard* on a Daily list item, so a day's jottings can become ideas.
4. **Whiteboard links against `[[links]]`.** A Whiteboard link between two Notes means nothing to the graph, Backlinks or a rename until "later" (§6, §18 Phase 5 risk a). That is the H3 kind of contradiction again: two kinds of link, and the map believes one of them.
   - *Recommendation:* settle the link's meaning in the Whiteboard WP. At minimum, the graph and Backlinks should show Whiteboard links, and Note cards in Board files should be updated when a note is renamed.
5. **The same keys mean different things on the Desk and the Page.** ⌘1–5 is the lens on the Desk and the nth tab on the Page; ⌘N is capture on the Desk and New Note on the Page; the Desk's arrows select where the diagram editor's arrows nudge (§8). The plan argues this deliberately. It is still the "same gesture, different behaviour" problem, now on purpose.
   - *Recommendation:* accept ⌘1–5 (the control sits where the tabs are). Keep ⌘N as *New Note* on the Desk (a document in the selected part, named in place) and use a different key, or typing, for capture.
6. **"Desk" changes meaning.** Today it is the Layout with the Browser pinned (`layout/store.ts:40-43`); it becomes the planning surface. Existing devices persisted on `desk` will open the planning surface. *(Inferred: the plan's Phase 1 migration covers panels, not this.)*
7. **A transient "selected but not a tab" note** (§12) is a fourth way a note can be "open", after a tab, Overview Recent and a Quick Open preview. Harmless if the status bar and path bar make it clear which note is loaded.

**Net:** the plan resolves the overlaps that belong to Project planning well (L3, M7, the Dashboard, half of M2). It does nothing for the Folio-wide ones (H1, H3, M1, M5, M6), which are the ones that make the app feel disconnected outside a Project. It adds one real new overlap, Whiteboard and Diagram. H1 and H2 are small and should land before or alongside Desk Phase 1, because the Desk puts the book's numbers and a note's fields side by side.

---

## What I could not verify
- I did not run the app; everything here comes from reading the code. The **Properties stale-field revert (H2)** and the **Corkboard card write racing an unsaved open note** are inferred from the code, not reproduced.
- **How far apart the two word counts are (H1)** is not measured. That they use different rules is confirmed.
- **Whether a persisted `layout: "desk"` would drop people onto the new Desk** depends on a migration that is not written yet.
