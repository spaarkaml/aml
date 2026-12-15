# WP-7.6 — Views
**Stage:** 7 · **Depends on:** 2.1, 2.5, 3.3 · **ADRs:** 004 (one-line addition proposed), 007, 011, 013 · **Sessions:** 2

## Goal
Notes already say what they are in their front matter — a type, a status, whatever fields
their template carries — and until now nothing read that across notes. A **View** is a saved
query shown as a table: every `type:character` with its role and what it wants, every
chapter with its status and word count, every note tagged `#todo`. One row per note, one
column per property, and a cell you can edit in place.

## Scope
- **In:** saving a query as a View; a table with chosen columns and a sort; editing a
  single-valued property in a cell; Views listed on the Overview and in the palette; *Save as
  View* from the Search panel.
- **Out (explicitly):** other shapes for a View (cards, a timeline, grouping into lanes);
  embedding a View inside a note; formulas and computed columns; filters that are not the
  query language; editing multi-valued properties in a cell.

## Design

### Nothing new is indexed
The index already holds every front-matter scalar and list item as a row of `props(note, key,
value)` (WP-2.1), and the query language already treats any `<key>:<value>` as a property
filter (WP-2.5). A View is therefore the search that exists plus a projection: the notes a
query matches, and for each the values of the columns asked for.

### Data: `.aml/views/<id>.yaml`
One file per View, one field or column per line. It is synced, so the line shape is the
feature (as it is for `boundings.yaml` and `types.yaml`); one file per View means two devices
that edit different Views never touch the same file, and deleting a View is deleting a file.

```yaml
# AML View (WP-7.6). One field per line: this file is synced, and
# line-per-field keeps merges clean. AML rewrites it in this shape.
name: "Cast"
query: "type:character"
sort: "title"
columns:
  - "role"
  - "wants"
```

- `id` is the file name: a slug of the name when the View is created, and it does not change
  when the View is renamed.
- `sort` is a column key; a leading `-` sorts descending. Absent means by title.
- The title column is always first and is not listed.
- Unknown keys are dropped on the next write, and the header says so.

**ADR-004.** The ADR lists where Folio-wide data lives (`config.yaml`, `boundings.yaml`). This
adds `.aml/views/` in the same spirit, exactly as WP-3.3 added `types.yaml`. Nothing in the
ADR is contradicted; a one-line addition to that list is **proposed for Bryce's yes**.

### Columns
| Key | Shows |
|---|---|
| `title` | the note's title; opens the note. Always present |
| `folder` | the folder the note is in |
| `words` | word count, right-aligned, summed in the footer |
| `modified` | when the file last changed, as a date |
| `tags` | every tag, inline and front matter |
| anything else | that front-matter key; several values are joined with a comma |

### IPC (Rust, `commands/views.rs`)
- `views_list() -> Vec<View>`
- `view_write(view: View) -> Vec<View>` — creates (empty `id`) or replaces.
- `view_delete(id: String) -> Vec<View>`
- `view_rows(query: String, columns: Vec<String>, sort: String) -> ViewRows` —
  `{ rows: [{ path, title, cells }], keys, total, error }`. `keys` is every property key found
  on the matching notes, most common first: what *+ Column* offers. A query that does not
  parse comes back as `error` with no rows, as it does in Search.
- `view_cell_write(path: String, key: String, value: String) -> ()` — sets one front-matter
  key through the same atomic, snapshot-taking write a Corkboard card uses. An empty value
  removes the key.

`View` is `{ id, name, query, sort, columns }`.

### UI
- **The View screen** takes the page, as the Project screen does. Its head carries the name
  (click to rename), the query (editable; the table follows as you type), a count, *+ Column*
  and a menu with *Delete View*.
- **The table.** Click a header to sort, again to reverse. A header's menu removes the column.
  Clicking a title opens the note and leaves the screen. Clicking any other cell edits it when
  the note has at most one value for that key; Enter saves, Escape abandons. A cell with
  several values is read-only and says to edit it in the note.
- **A sensible start.** A new View whose query is exactly `type:<id>` starts with that type's
  own fields as its columns — the keys its template carries (WP-3.3).
- **Where Views are found.** A *Views* section on the Overview; *New View…* and one *Open View*
  command per View in the palette; *Save as View* beside the query in the Search panel.
- **Empty and error states.** No query: "Type a query to choose the notes". No matches: the
  query and "matches no notes". A parse error: the parser's own message.

### Edge cases
- A note open in the editor with unsaved changes is saved before a cell write, so the write's
  `mtime` check cannot trip on AML's own edit.
- A View file that cannot be parsed is skipped, not deleted.
- A column whose key no note carries shows empty cells; it is not removed.
- Rows are capped at 2,000; `total` still reports the real number.

**Dependencies:** none added.

## Acceptance criteria
- [x] A View file round-trips: written, read back, equal — including a name with quotes and a
      query with a quoted phrase.
- [x] `view_rows` returns the notes the query matches with the asked-for cells, sorted, and
      reports the property keys found.
- [x] Numeric columns sort numerically, not as text.
- [x] A cell edit lands in the note's front matter and nowhere else in the file.
- [x] E2E: save a search as a View, add a column, sort by it, edit a cell, and find the View
      again from the Overview after a reload.
- [ ] **Gate 7:** `docs/qa/stage-7.md` §21–§23.

## Tests
- Unit (Rust): the file format; `view_rows` projection, sort and keys; slug collisions.
- Unit (TS): sort toggling, default columns for a `type:` query.
- E2E: `e2e/views.spec.ts`.

## Docs to update
ARCHITECTURE.md (new section), CHANGELOG, plan row 7.6, glossary (**View** — proposed),
`docs/qa/stage-7.md`, CLAUDE.md.
