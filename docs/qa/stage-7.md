# Stage 7 — Manual QA script

WP-7.3 (link graph, §1–§9) and WP-7.1 (diagrams, §10–§18) are built. Record results in
`docs/qa/results/YYYY-MM-DD-stage-7.md`.

## Link graph (WP-7.3)

| # | Step | Expect | Pass |
|---|---|---|---|
| 1 | Open a real Folio and press **⌘⇧G** | The whole Folio, drawn within a second or two; the count underneath matches the note count you expect; notes nothing links to are there too, out at the edges | ☐ |
| 2 | Look at the Boundings | Each Bounding is a recognisable clump in its own colour, and the key names every colour on screen and no others | ☐ |
| 3 | Close it and open it again | The same picture. A graph that rearranges itself each time is one you have to re-read | ☐ |
| 4 | Click a note; then reopen the graph and **⌥-click** one | Click opens the note and closes the graph; ⌥-click re-centres the graph on that note without leaving | ☐ |
| 5 | Switch to **Around this note** and change Steps from 1 to 3 | One step shows what it links to *and what links to it*; three shows more. The count underneath says which note it is around | ☐ |
| 6 | Drag a note somewhere, then let the rest settle | It stays where you put it; everything else arranges itself around it | ☐ |
| 7 | Open the **Graph** section in the Context panel while writing | The open note and its immediate neighbours; a note connected to nothing says so rather than drawing a lonely dot | ☐ |
| 8 | Switch between Paper and Ink with the graph open | The drawing repaints in the new palette — no dark-on-dark, no stale colours | ☐ |
| 8a | Look at the whole-Folio graph as a picture | Each Bounding is a soft tinted region with its name over it; links curve; names do not pile on top of each other; hovering a note shows a small card and sets the rest back | ☐ |
| 8b | Pinch, two-finger scroll, then press **Show everything** (bottom right); hover a Bounding in the key | Pinch zooms about the pointer, two fingers pan, the window itself never zooms; Show everything glides back to the whole graph; the Bounding you hover comes forward | ☐ |
| 9 | *(If the Folio is large)* Open the whole-Folio graph on a Folio of more than 1200 notes | It says it is drawing the most connected of however many, and still moves smoothly | ☐ |

## Diagrams (WP-7.1)

| # | Step | Expect | Pass |
|---|---|---|---|
| 10 | Right-click in the middle of a note's prose | A menu with **Insert diagram** — and right-clicking a misspelled word still gives spelling suggestions instead | ☐ |
| 11 | Draw a formulation: a Belief, a Feeling, a Behaviour and a Body, joined into a loop | Clicking a shape in the left rail then the page places it where you pointed; each shape is the right outline; the labels are the words you typed | ☐ |
| 12 | Select a shape and drag from one of its four dots onto another | A link appears and *stays attached* when you then drag either shape around | ☐ |
| 13 | Set one link to **Suppresses** and give another the label `−` | The bar head and the sign are drawn, and they are still there after saving and re-opening | ☐ |
| 14 | Draw a **Circle** grouping around three shapes, name it, then drag the circle | The three shapes move with it; a shape outside it does not | ☐ |
| 15 | Press **Insert** | The editor closes and the drawing is in the note as an image; the markdown holds a plain `![…](assets/….svg)` link (check the file on disk) | ☐ |
| 16 | Right-click the drawing → **Edit diagram**, change something, **Save** | It re-opens with everything as it was, including what each link *means*; saving leaves **one** file in `assets/` — not a second copy | ☐ |
| 17 | Open the same note's `assets/….svg` in Preview, a browser, and on the NAS | It renders as a normal image everywhere, with its own background — nothing missing, nothing dark-on-dark | ☐ |
| 18 | Switch between Paper and Ink with a diagram on screen and in the editor | The editor follows Appearance; the saved file stays legible in both (its colours are yours and do not change, its text and page do) | ☐ |
| 19 | *(WP-7.3 follow-up)* Open the Overview with a real Folio | The graph sits beside Recent as a small map, fitted and centred, with the Boundings tinted and named | ☐ |
| 20 | *(WP-7.3 follow-up)* Click a note in the small map, then come back and press **Expand** | The click opens the note; Expand opens the full graph over everything, showing the whole Folio; Escape closes it and the card is still there | ☐ |
| 21 | *(WP-7.6)* Search for something you would want as a list — `type:chapter`, or a status — and press **Save as View**. Add two columns and sort by one | The same notes as the search, one row each; the columns offered are the properties those notes actually carry; a numeric column sorts as numbers; *Words* is totalled at the foot | ☐ |
| 22 | *(WP-7.6)* Edit a cell, then open that note and look at its Properties (and the file on disk) | The value is in the note's own front matter and nothing else in the file moved; History has a Snapshot from before the edit. A cell holding a list is shown and not editable | ☐ |
| 23 | *(WP-7.6)* Open the same Folio on the PC | The View is there, on the Overview and in the palette, with the same columns and sort. `.aml/views/<id>.yaml` is readable, one line per field and per column | ☐ |
| 24 | *(WP-5.11)* In a note, insert a diagram; place four cards without re-picking the tool, typing each label as you go; link them; drag one and press ⌘Z once | Each card is labelled by typing straight after placing it; one ⌘Z puts the dragged card back and nothing else. On the trackpad, two fingers pan and a pinch zooms | ☐ |
| 25 | *(WP-5.11)* With unsaved changes in the diagram, press Escape, then click outside it | Both ask before discarding, and *Keep editing* keeps everything. A diagram saved by 0.6.0 opens and looks exactly as it did | ☐ |
| 26 | *(WP-5.11)* From the Overview, capture three thoughts in a row, then open today's note | Three list items at the end of it, the caret after them; you never left the Overview while capturing | ☐ |
| 27 | *(WP-7.7)* On a Whiteboard in the real Mac app: pinch, two-finger scroll, Space-drag; leave and come back | It zooms at the pointer and pans smoothly; it is where you left it | ☐ |
| 28 | *(WP-7.7)* Place two notes and four ideas, link them, name a link, draw a Frame round three and drag it | The three move with the Frame; links stay attached; each ⌘Z takes back one thing | ☐ |
| 29 | *(WP-7.7)* *Make a Note* from an idea with three lines | A document in the part you chose, named from the first line, the rest its synopsis; the card keeps its place and links | ☐ |
| 30 | *(WP-7.7)* Rename a note that has a card, then move it to another part | The card follows both times | ☐ |
| 31 | *(WP-7.7)* Draw something and press ⌘Q within half a second; open AML again | It is there | ☐ |
| 32 | *(WP-7.7)* Open the Project's `whiteboards` folder in Finder and the `.svg` in a browser | An ordinary picture with everything on it | ☐ |
| 33 | *(WP-7.7)* Open the same Whiteboard on the PC, change it there, then change it here before it syncs | It says it was changed somewhere else, or a conflict appears under Conflicts; nothing is written over without asking | ☐ |
| 34 | *(WP-7.7)* On the Desk drag a document from the Binder on to the Whiteboard (Mac and Windows) | Its card is where you let go | ☐ |
