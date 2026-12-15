//! What a View shows (WP-7.6): the notes a query matches, and for each the values of the
//! columns asked for.
//!
//! Nothing here is new to the index. `props` has held every front-matter scalar and list item
//! since WP-2.1 and the search language has matched on them since WP-2.5; a View is that
//! search plus a projection, which is why it can never disagree with what Search finds.

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use specta::Type;

use super::{sql_err, Index};
use crate::folio::Result;

/// More rows than this is a query to narrow, not a table to read; `total` still tells the truth.
pub const MAX_ROWS: usize = 2000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ViewRow {
    pub path: String,
    pub title: String,
    /// One entry per column, each the values that note has for it. Several values means a
    /// list in the front matter, which the table shows but does not offer to edit.
    pub cells: Vec<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ViewRows {
    pub rows: Vec<ViewRow>,
    /// Every property key found on the matching notes, most common first: what a column can be.
    pub keys: Vec<String>,
    pub total: u32,
    /// Set when the query could not be parsed; `rows` is then empty.
    pub error: Option<String>,
}

/// Columns the index answers itself rather than from front matter.
pub const BUILT_IN: [&str; 4] = ["folder", "words", "modified", "tags"];

fn folder_of(path: &str) -> String {
    path.rsplit_once('/')
        .map(|(dir, _)| dir.to_string())
        .unwrap_or_default()
}

/// Numbers sort as numbers and everything else as text without regard to case. A cell with
/// nothing in it goes last whichever way the column is sorted — an empty value is not the
/// smallest value, it is the absence of one.
fn compare(a: &[String], b: &[String], descending: bool) -> Ordering {
    let (a, b) = (a.join(", "), b.join(", "));
    match (a.is_empty(), b.is_empty()) {
        (true, true) => return Ordering::Equal,
        (true, false) => return Ordering::Greater,
        (false, true) => return Ordering::Less,
        _ => {}
    }
    let ordering = match (a.parse::<f64>(), b.parse::<f64>()) {
        (Ok(x), Ok(y)) => x.partial_cmp(&y).unwrap_or(Ordering::Equal),
        _ => a.to_lowercase().cmp(&b.to_lowercase()),
    };
    if descending {
        ordering.reverse()
    } else {
        ordering
    }
}

impl Index {
    /// Runs `query` and lays the matches out under `columns`, sorted by `sort` (a column key,
    /// `-` in front for descending; anything else sorts by title).
    pub fn view_rows(&self, query: &str, columns: &[String], sort: &str) -> Result<ViewRows> {
        let found = self.search_query(query, usize::MAX)?;
        if found.error.is_some() {
            return Ok(ViewRows {
                rows: Vec::new(),
                keys: Vec::new(),
                total: 0,
                error: found.error,
            });
        }
        let matched: HashSet<&str> = found.results.iter().map(|r| r.path.as_str()).collect();

        // Words and mtime for the matches. One pass over `notes` beats a query per row.
        let mut facts: HashMap<String, (u32, i64)> = HashMap::new();
        let mut stmt = self
            .conn
            .prepare("SELECT path, words, mtime FROM notes")
            .map_err(sql_err)?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                ))
            })
            .map_err(sql_err)?;
        for (path, words, mtime) in rows.flatten() {
            if matched.contains(path.as_str()) {
                facts.insert(path, (words as u32, mtime));
            }
        }

        // Properties as written — the search's own copy is lower-cased for matching, and a
        // table has to show what the note says.
        let mut props: HashMap<String, Vec<(String, String)>> = HashMap::new();
        let mut stmt = self
            .conn
            .prepare(
                "SELECT n.path, p.key, p.value FROM props p JOIN notes n ON n.id = p.note
                 ORDER BY p.rowid",
            )
            .map_err(sql_err)?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(sql_err)?;
        for (path, key, value) in rows.flatten() {
            if matched.contains(path.as_str()) {
                props.entry(path).or_default().push((key, value));
            }
        }
        let tags = self.all_tags()?;

        // What a column could be: every key in play, the ones most notes carry first.
        let mut counts: HashMap<String, u32> = HashMap::new();
        for list in props.values() {
            let mut seen: HashSet<String> = HashSet::new();
            for (key, _) in list {
                let key = key.to_lowercase();
                if key != "title" && seen.insert(key.clone()) {
                    *counts.entry(key).or_default() += 1;
                }
            }
        }
        let mut keys: Vec<(String, u32)> = counts.into_iter().collect();
        keys.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

        let empty: Vec<(String, String)> = Vec::new();
        let mut out: Vec<ViewRow> = found
            .results
            .iter()
            .map(|r| {
                let (words, mtime) = facts.get(&r.path).copied().unwrap_or_default();
                let own = props.get(&r.path).unwrap_or(&empty);
                let cells = columns
                    .iter()
                    .map(|column| match column.to_lowercase().as_str() {
                        "folder" => vec![folder_of(&r.path)],
                        "words" => vec![words.to_string()],
                        // Milliseconds: the page formats it, in the reader's own time zone.
                        "modified" => vec![mtime.to_string()],
                        "tags" => {
                            let mut list = tags.get(&r.path).cloned().unwrap_or_default();
                            list.sort();
                            list.dedup();
                            list
                        }
                        key => own
                            .iter()
                            .filter(|(k, _)| k.to_lowercase() == key)
                            .map(|(_, v)| v.clone())
                            .collect(),
                    })
                    .collect();
                ViewRow {
                    path: r.path.clone(),
                    title: r.title.clone(),
                    cells,
                }
            })
            .collect();

        let (key, descending) = match sort.strip_prefix('-') {
            Some(k) => (k.to_lowercase(), true),
            None => (sort.to_lowercase(), false),
        };
        let column = columns.iter().position(|c| c.to_lowercase() == key);
        out.sort_by(|a, b| {
            let by_title = || a.title.to_lowercase().cmp(&b.title.to_lowercase());
            match column {
                Some(i) => compare(&a.cells[i], &b.cells[i], descending).then_with(by_title),
                None if descending => by_title().reverse(),
                None => by_title(),
            }
            .then_with(|| a.path.cmp(&b.path))
        });
        out.truncate(MAX_ROWS);

        Ok(ViewRows {
            rows: out,
            keys: keys.into_iter().map(|(k, _)| k).collect(),
            total: found.total,
            error: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::folio::Folio;

    fn folio() -> (tempfile::TempDir, Index) {
        let dir = tempfile::tempdir().unwrap();
        let folio = Folio::create(dir.path(), Some("T")).unwrap();
        let write = |rel: &str, text: &str| {
            let path = dir.path().join(rel);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        };
        write(
            "cast/Anna.md",
            "---\ntype: character\nrole: lead\nage: 9\naliases: [Annie, Ms K]\n---\n# Anna\n\nOne two three.\n",
        );
        write(
            "cast/Tom.md",
            "---\ntype: character\nrole: Rival\nage: 41\n---\n# Tom\n\nOne two.\n",
        );
        write(
            "cast/Zed.md",
            "---\ntype: character\n---\n# Zed\n\n#minor\n",
        );
        write("Chapter.md", "---\ntype: chapter\n---\n# Chapter\n");
        let index = Index::open(&dir.path().join("idx.sqlite"), &folio).unwrap();
        index.refresh(&mut |_, _| {}).unwrap();
        (dir, index)
    }

    fn cols(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn a_view_is_the_search_with_columns() {
        let (_dir, index) = folio();
        let v = index
            .view_rows("type:character", &cols(&["role", "aliases", "folder"]), "")
            .unwrap();
        assert_eq!(v.total, 3);
        let titles: Vec<&str> = v.rows.iter().map(|r| r.title.as_str()).collect();
        assert_eq!(titles, vec!["Anna", "Tom", "Zed"]);
        assert_eq!(v.rows[0].cells[0], vec!["lead"]);
        assert_eq!(v.rows[0].cells[1], vec!["Annie", "Ms K"]);
        assert_eq!(v.rows[0].cells[2], vec!["cast"]);
        assert!(v.rows[2].cells[0].is_empty(), "no role is an empty cell");
    }

    #[test]
    fn keys_are_what_the_matches_carry_most_common_first() {
        let (_dir, index) = folio();
        let v = index.view_rows("type:character", &[], "").unwrap();
        assert_eq!(v.keys[0], "type");
        assert!(v.keys.contains(&"role".to_string()) && v.keys.contains(&"age".to_string()));
        assert!(!v.keys.contains(&"title".to_string()));
    }

    #[test]
    fn numbers_sort_as_numbers_and_empties_go_last_both_ways() {
        let (_dir, index) = folio();
        let up = index
            .view_rows("type:character", &cols(&["age"]), "age")
            .unwrap();
        let order =
            |v: &ViewRows| -> Vec<String> { v.rows.iter().map(|r| r.title.clone()).collect() };
        assert_eq!(
            order(&up),
            vec!["Anna", "Tom", "Zed"],
            "9 before 41, not after"
        );
        let down = index
            .view_rows("type:character", &cols(&["age"]), "-age")
            .unwrap();
        assert_eq!(order(&down), vec!["Tom", "Anna", "Zed"]);
    }

    #[test]
    fn built_in_columns_come_from_the_index() {
        let (_dir, index) = folio();
        let v = index
            .view_rows(
                "type:character",
                &cols(&["words", "tags", "modified"]),
                "-words",
            )
            .unwrap();
        assert_eq!(v.rows[0].title, "Anna");
        assert_eq!(v.rows[2].cells[1], vec!["minor"]);
        assert!(v.rows[0].cells[2][0].parse::<i64>().unwrap() > 0);
    }

    #[test]
    fn a_query_that_does_not_parse_says_so() {
        let (_dir, index) = folio();
        let v = index.view_rows("/(/", &[], "").unwrap();
        assert!(v.error.is_some() && v.rows.is_empty());
        let none = index.view_rows("", &[], "").unwrap();
        assert!(none.error.is_none() && none.rows.is_empty());
    }
}
