//! What the Binder needs to know about each note in a Project (WP-5.1): its word count, the
//! three properties a card shows and the plot threads it is on (WP-5.10). One query per
//! Project rather than one per note, for
//! the same reason `types_by_note` exists — a hundred-scene book is a hundred round trips
//! otherwise.

use std::collections::HashMap;

use rusqlite::params;

use super::{sql_err, Index};
use crate::folio::Result;
use crate::project::{NoteCard, LABEL_KEY, STATUS_KEY, SYNOPSIS_KEY, THREADS_KEY};

/// Escapes a path prefix for `LIKE`, so a folder with a `%` or `_` in its name still matches
/// only itself.
fn like_prefix(prefix: &str) -> String {
    format!(
        "{}/%",
        prefix
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    )
}

impl Index {
    /// Every note at or under `prefix`, as `path → card`.
    pub fn cards_under(&self, prefix: &str) -> Result<HashMap<String, NoteCard>> {
        let like = like_prefix(prefix);
        let mut out: HashMap<String, NoteCard> = HashMap::new();

        let mut stmt = self
            .conn
            .prepare("SELECT path, words FROM notes WHERE path LIKE ?1 ESCAPE '\\'")
            .map_err(sql_err)?;
        let rows = stmt
            .query_map(params![like], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as u32))
            })
            .map_err(sql_err)?;
        for row in rows {
            let (path, words) = row.map_err(sql_err)?;
            out.entry(path).or_default().words = words;
        }

        let mut stmt = self
            .conn
            .prepare(
                "SELECT n.path, p.key, p.value FROM props p JOIN notes n ON n.id = p.note
                 WHERE n.path LIKE ?1 ESCAPE '\\' AND p.key IN (?2, ?3, ?4, ?5, 'type')
                 ORDER BY p.rowid",
            )
            .map_err(sql_err)?;
        let rows = stmt
            .query_map(
                params![like, SYNOPSIS_KEY, LABEL_KEY, STATUS_KEY, THREADS_KEY],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                },
            )
            .map_err(sql_err)?;
        for row in rows {
            let (path, key, value) = row.map_err(sql_err)?;
            let card = out.entry(path).or_default();
            match key.as_str() {
                SYNOPSIS_KEY => card.synopsis = value,
                LABEL_KEY => card.label = value,
                // Held lower-cased, as the index keeps a Type everywhere else.
                "type" => card.note_type = value.to_lowercase(),
                STATUS_KEY => card.status = value,
                // A list is one row per item, in the order the note wrote them — which is
                // why the query is ordered: the first thread named is the first shown.
                THREADS_KEY if !card.threads.contains(&value) => card.threads.push(value),
                _ => {}
            }
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_prefix_matches_the_folder_and_nothing_that_merely_starts_with_it() {
        assert_eq!(like_prefix("Books"), "Books/%");
        assert_eq!(like_prefix("Draft_1"), "Draft\\_1/%");
    }

    #[test]
    fn a_card_carries_the_threads_its_note_names_in_the_notes_own_order() {
        let dir = tempfile::tempdir().unwrap();
        let folio = crate::folio::Folio::create(dir.path(), Some("Writing")).unwrap();
        let book = dir.path().join("Book");
        std::fs::create_dir_all(book.join("part one")).unwrap();
        std::fs::write(
            book.join("part one/01.md"),
            "---\nstatus: drafting\nthreads: [Romance, Main plot, Romance]\n---\n\nThree words here.\n",
        )
        .unwrap();
        // A block list, and the comma that is the reason one is ever written.
        std::fs::write(
            book.join("02.md"),
            "---\nthreads:\n  - 'The debt, and who pays'\n  - Main plot\n---\n",
        )
        .unwrap();
        std::fs::write(
            book.join("03.md"),
            "---\ntype: Scene\n---\n# On no thread\n",
        )
        .unwrap();
        std::fs::write(
            dir.path().join("Bookish.md"),
            "---\nthreads: [Elsewhere]\n---\n",
        )
        .unwrap();

        let index = Index::open(&dir.path().join("idx.sqlite"), &folio).unwrap();
        index.refresh(&mut |_, _| {}).unwrap();
        let cards = index.cards_under("Book").unwrap();
        assert_eq!(cards.len(), 3);
        let first = &cards["Book/part one/01.md"];
        assert_eq!(first.threads, ["Romance", "Main plot"]);
        assert_eq!(first.status, "drafting");
        assert_eq!(first.words, 3);
        assert_eq!(
            cards["Book/02.md"].threads,
            ["The debt, and who pays", "Main plot"]
        );
        assert!(cards["Book/03.md"].threads.is_empty());
        // A card carries the Type its note declares, and none when it declares none.
        assert_eq!(cards["Book/03.md"].note_type, "scene");
        assert_eq!(first.note_type, "");
    }
}
