# Stage 5 — Manual QA script

Run against your real Folio on the Mac (and later the PC). Record results in
`docs/qa/results/YYYY-MM-DD-stage-5.md`.

Quality Gate 5 needs WP-5.4 (Outliner), 5.5 (Stitch), 5.6 (Research) and 5.7 (Layouts) as
well; its fourth line also needs the **Conflicts panel (WP-4.2)**, which does not exist yet,
and Stitch's line needs the **snapshot engine (WP-4.1)**, which does not either. The lines
below are what WP-5.1, 5.2, 5.3 and 5.8 can be signed on.

| # | Step | Expect | Pass |
|---|---|---|---|
| 1 | *(WP-5.1)* Take a real manuscript folder — parts as folders, scenes as notes — and make it a Project from the Browser's context menu | Everything already in the folder is in the Binder straight away, nested as the folders are, in the Browser's order; nothing moved on disk; `project.aml.yaml` is readable and one item per line | ☐ |
| 2 | *(WP-5.1)* Add a note to the Project folder from Finder, and delete another from Finder, with AML open | The new one appears in the Binder within a second or two; the deleted one goes; the manifest still names the deleted one (open the file and check) — it is kept in case it is only late to sync | ☐ |
| 3 | *(WP-5.2)* Reorder six scenes by dragging inside a part, then quit AML and reopen it | The order is the one you set; it came from the manifest, so the PC will see it too | ☐ |
| 4 | *(WP-5.2)* Drag a scene from one part into another, and drop another onto a part's middle | **The file moves** — check in Finder. If anything linked to it, the rename dialog offered to rewrite the links | ☐ |
| 5 | *(WP-5.2)* Put the caret at the top of a section in a long chapter and press ⌘⇧K | The rest of the chapter is a new document beside it, named after its heading, in the Binder straight after it, and open. The chapter you split ends cleanly — no empty heading left behind | ☐ |
| 6 | *(WP-5.3)* On the Corkboard, write a synopsis on four cards and give three of them a status | The text is in each note's own front matter (check the YAML view, or the file); nothing else in the file changed | ☐ |
| 7 | *(WP-5.3)* Colour by status, then by type | The key names every value; the same word is the same colour after a restart and on the PC | ☐ |
| 8 | *(WP-5.3)* Reorder two cards on the board, then look at the Binder | **Gate 5's first line.** The Binder and the Corkboard agree, and so does the manifest | ☐ |
| 9 | *(WP-5.2)* Untick three scenes, then untick a whole part | They dim and strike through; the part takes its scenes with it; `exclude:` in the manifest holds only the part, not its children | ☐ |
| 10 | *(WP-5.8)* Give the Project a target and a deadline a month out | The ring counts the words a compile would take, not every word in the folder; the pace is words a day and falls as you write; both live in `project.aml.yaml`, so the PC has them | ☐ |
| 11 | *(WP-5.8)* Compare the dashboard's totals with a compile-order word count you trust | Documents, parts and words agree; "in the compile" is lower by exactly what you unticked in §9 | ☐ |
| 12 | *(WP-5.1)* Open the same Project on the PC, reorder there, and come back | **Gate 5's fourth line, in part.** Both sides agree. If Syncthing wrote a `*.sync-conflict-*` manifest, note it here — the line-wise merge that is meant to handle it is WP-4.2 and is not built | ☐ |
| 13 | *(WP-5.10)* In a real Project open **Threads**, add two threads, and put a dozen documents on them — some on both | Lanes run left to right in Binder order; a document on two threads has a card in each lane; the file reads `threads: [A, B]` and nothing else in it moved | ☐ |
| 14 | *(WP-5.10)* Read a lane's header against what you know of the book | *in N of M · longest gap G* is right, counted in parts (or chapters, with no parts); the lane for documents on no thread holds exactly the ones you have not assigned | ☐ |
| 15 | *(WP-5.10)* Rename a thread, reorder two lanes, then open the Project on the PC | Every document that carried the old name carries the new one; the lane order arrived through `project.aml.yaml`, one thread per line | ☐ |
| 16 | *(WP-5.9)* On a real Project choose **Add a Story Bible**; add three characters with the names and `aliases` your manuscript uses | A `bible` folder, four Templates in `_templates/` and four Views appear, and nothing that was already there changed. The characters are **not** in the Binder, the Corkboard or the Project's word count | ☐ |
| 17 | *(WP-5.9)* Open **Appearances** and check two characters against chapters you know well | A dot wherever the chapter names them — by title or by any alias — and none where it does not; the row's *last seen in…* is right. Add a missing alias to a note and the dots it was missing arrive | ☐ |
| 18 | *(WP-5.9)* Open the *Cast* View and edit a role there | The character's own front matter changed; *Add a Story Bible* a second time changes nothing | ☐ |
| 19 | *(WP-5.11)* On the Corkboard of a real Project, add five cards in a row to one part with *+ Card*, then rename one from its menu | Five names and five Enters, never leaving the Corkboard; the cards stay in the order added, including after the rename; each is a file in that part | ☐ |
| 20 | *(WP-5.11)* Open a card, press ⌘[, then ⌘]; then Escape on the Corkboard | Back is the Corkboard with that card ringed; Forward is the note again; Escape closes the screen. ⌘⇧C from a chapter opens the Corkboard on that chapter | ☐ |
| 21 | *(WP-5.11)* With a chapter open, open the Context panel and use the **Project** section: change the status, turn a thread on, press next | The chapter's own front matter changed (check Properties and the file); ⌘Z undoes it; next walks the book in Binder order | ☐ |
| 22 | *(WP-5.11)* In a note inside a Project, write six bullet ideas, two with a point indented under them, and run **Turn List into Notes** | Six new documents after that note in the Binder, in order; the indented points are their synopses on the Corkboard; the list is now six links; running it again makes nothing | ☐ |
| 23 | *(WP-5.11)* Outline a chapter as a card whose synopsis names two characters, before writing any of it; open Appearances | Both characters show against that chapter | ☐ |
| 24 | *(WP-5.12)* With a chapter open press ⇧⌘L, then ⇧⌘L again | The Desk, with that chapter selected; then the Page, with the caret where it was. Each keeps its own panels | ☐ |
| 25 | *(WP-5.12)* On the Desk select a card, go through ⌘1 to ⌘5, then the arrow keys, then ⌘↩ | The same note is selected in every Lens that shows it; the arrows move between cards; ⌘↩ opens it on the Page. Selecting alone never opens a tab | ☐ |
| 26 | *(WP-5.12)* In the real Mac app: select a chapter, type a sentence in its text in the Context panel, press Escape, then Space, then ⌘↩, then ⌘Z | The sentence is in the note; Space widens the panel over the Desk and puts it back; on the Page the caret is where it was and ⌘Z undoes the sentence. The slash menu, a link and right-click all work in the panel | ☐ |
| 27 | *(WP-5.12)* Select a note in the panel's text, type half a word, and at once click another card | The half word is in the first note and not the second | ☐ |
| 28 | *(WP-5.12)* Select six cards (⇧ and ⌘ click) and set their status | All six files changed, one line each | ☐ |
| 29 | *(WP-5.12)* With nothing selected, type an idea, Return, another, Tab, a third, Return; then do the same from the Corkboard | Three ideas, the third linked from the second, no mouse and no Save. From the Corkboard it says which Whiteboard, and *Show* goes there | ☐ |
| 30 | *(WP-5.12)* Outliner: add a column, edit a cell of the selected note, sort, total; then clear the sort and move a row with ⌥↓ | The note's own front matter changed and no conflict notice appeared; the total is right; the Binder has the new order | ☐ |
| 31 | *(WP-5.12)* On the Page with a Project entered, open a note that is not in it from the Browser | It opens and the Project is still entered | ☐ |
| 32 | *(WP-5.13)* Put a comment and `code: 007` in a note's front matter, then change its status in the Context panel | The comment and `007` are exactly as typed; only the status line changed | ☐ |
| 33 | *(WP-5.13)* Open a note with an old `label:` | It is under Properties, and still in the file | ☐ |
