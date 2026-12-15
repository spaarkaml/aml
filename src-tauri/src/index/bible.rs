//! What the index knows about a story bible's notes (WP-5.9): what each is called, and what
//! Type it is. One query per bible rather than one per note, as `cards_under` is for a Binder.

use std::collections::HashMap;

use rusqlite::params;
use serde::{Deserialize, Serialize};
use specta::Type;

use super::{sql_err, Index};
use crate::folio::Result;

/// A note in the bible, with everything the manuscript might call it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BibleNote {
    pub path: String,
    pub title: String,
    /// The note's front-matter `type:`, or empty when it has none.
    pub r#type: String,
    pub aliases: Vec<String>,
}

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
    /// Every note under `prefix` (a Folio-relative folder), by path.
    pub fn bible_notes(&self, prefix: &str) -> Result<Vec<BibleNote>> {
        let like = like_prefix(prefix);
        let mut notes: Vec<BibleNote> = Vec::new();
        let mut at: HashMap<i64, usize> = HashMap::new();

        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, path, title FROM notes WHERE path LIKE ?1 ESCAPE '\\' ORDER BY path",
            )
            .map_err(sql_err)?;
        let rows = stmt
            .query_map(params![like], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(sql_err)?;
        for (id, path, title) in rows.flatten() {
            at.insert(id, notes.len());
            notes.push(BibleNote {
                path,
                title,
                r#type: String::new(),
                aliases: Vec::new(),
            });
        }

        let mut stmt = self
            .conn
            .prepare(
                "SELECT a.note, a.alias FROM aliases a JOIN notes n ON n.id = a.note
                 WHERE n.path LIKE ?1 ESCAPE '\\'",
            )
            .map_err(sql_err)?;
        let rows = stmt
            .query_map(params![like], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })
            .map_err(sql_err)?;
        for (id, alias) in rows.flatten() {
            if let Some(&i) = at.get(&id) {
                notes[i].aliases.push(alias);
            }
        }

        let mut stmt = self
            .conn
            .prepare(
                "SELECT p.note, p.value FROM props p JOIN notes n ON n.id = p.note
                 WHERE n.path LIKE ?1 ESCAPE '\\' AND p.key = 'type'",
            )
            .map_err(sql_err)?;
        let rows = stmt
            .query_map(params![like], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })
            .map_err(sql_err)?;
        for (id, value) in rows.flatten() {
            if let Some(&i) = at.get(&id) {
                notes[i].r#type = value.to_lowercase();
            }
        }
        Ok(notes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::folio::Folio;

    #[test]
    fn the_bible_is_the_notes_under_its_folder_with_their_names() {
        let dir = tempfile::tempdir().unwrap();
        let folio = Folio::create(dir.path(), Some("T")).unwrap();
        let write = |rel: &str, text: &str| {
            let path = dir.path().join(rel);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        };
        write(
            "Book/bible/character/Anna Kovacs.md",
            "---\ntype: character\naliases: [Annie, Ms Kovacs]\n---\n# Anna Kovacs\n",
        );
        write(
            "Book/bible/place/The Flats.md",
            "---\ntype: Place\n---\n# The Flats\n",
        );
        write("Book/bible_notes/Not it.md", "# Not it\n");
        write("Book/01 Arrival.md", "# Arrival\n");
        let index = Index::open(&dir.path().join("idx.sqlite"), &folio).unwrap();
        index.refresh(&mut |_, _| {}).unwrap();

        let notes = index.bible_notes("Book/bible").unwrap();
        assert_eq!(
            notes.len(),
            2,
            "a folder that merely starts with the name is not it"
        );
        assert_eq!(notes[0].title, "Anna Kovacs");
        assert_eq!(notes[0].r#type, "character");
        assert_eq!(notes[0].aliases, vec!["Annie", "Ms Kovacs"]);
        assert_eq!(notes[1].r#type, "place");
        assert!(notes[1].aliases.is_empty());
    }
}
