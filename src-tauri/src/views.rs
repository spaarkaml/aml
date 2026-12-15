//! Views (WP-7.6): a saved query shown as a table, kept in `.aml/views/<id>.yaml` inside the
//! Folio so it travels with it.
//!
//! A View holds no notes and no data of its own. It is a query in the search language and a
//! list of columns, and what it shows is worked out from the index every time it is opened —
//! so there is nothing here that can go stale, and nothing that is the source of truth for
//! anything a note says about itself.
//!
//! One file per View rather than one file for all of them, because the directory is synced:
//! two devices that edit different Views never touch the same file, and deleting a View is
//! deleting a file. Within a file it is one field or one column per line, for the same reason
//! `boundings.yaml` is one note per line. Like that file this is a small strict subset written
//! by hand, anything the reader does not recognise is dropped on the next write, and the file
//! says so at the top.

use std::fs;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::boundings::{quote, unquote};
use crate::folio::{write_atomic, Folio, FolioError, Result};

pub const VIEWS_DIR: &str = ".aml/views";
const HEADER: &str = "# AML View (WP-7.6). One field per line: this file is synced, and\n# line-per-field keeps merges clean. AML rewrites it in this shape.\n";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct View {
    /// The file's name without its extension. Stable: renaming the View does not change it.
    /// Empty on the way in means "create one".
    pub id: String,
    pub name: String,
    /// In the search language (`index/search.rs`).
    pub query: String,
    /// A column key; a leading `-` sorts descending. Empty sorts by title.
    pub sort: String,
    /// Property keys and built-in columns, in order. The title is always first and not listed.
    pub columns: Vec<String>,
}

/// Reads one View file. `None` when it has no name — a file that is not a View is skipped
/// rather than shown as an empty one, and never rewritten.
pub fn parse(id: &str, text: &str) -> Option<View> {
    let mut view = View {
        id: id.to_string(),
        name: String::new(),
        query: String::new(),
        sort: String::new(),
        columns: Vec::new(),
    };
    let mut in_columns = false;
    for line in text.lines() {
        if line.trim().is_empty() || line.trim_start().starts_with('#') {
            continue;
        }
        if in_columns {
            if let Some(item) = line.trim_start().strip_prefix("- ") {
                let key = unquote(item);
                if !key.is_empty() && !view.columns.contains(&key) {
                    view.columns.push(key);
                }
                continue;
            }
            in_columns = false;
        }
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        match key.trim() {
            "name" => view.name = unquote(value),
            "query" => view.query = unquote(value),
            "sort" => view.sort = unquote(value),
            "columns" => in_columns = true,
            _ => {}
        }
    }
    (!view.name.is_empty()).then_some(view)
}

pub fn to_yaml(view: &View) -> String {
    let mut out = String::from(HEADER);
    out.push_str(&format!("name: {}\n", quote(&view.name)));
    out.push_str(&format!("query: {}\n", quote(&view.query)));
    if !view.sort.is_empty() {
        out.push_str(&format!("sort: {}\n", quote(&view.sort)));
    }
    if !view.columns.is_empty() {
        out.push_str("columns:\n");
        for c in &view.columns {
            out.push_str(&format!("  - {}\n", quote(c)));
        }
    }
    out
}

/// A file-name-safe id for a new View, unique among `taken`.
pub fn slug(name: &str, taken: &[String]) -> String {
    let base = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let base = if base.is_empty() {
        "view".to_string()
    } else {
        base
    };
    if !taken.contains(&base) {
        return base;
    }
    (2..)
        .map(|n| format!("{base}-{n}"))
        .find(|c| !taken.contains(c))
        .unwrap_or(base)
}

/// An id names a file, so it is held to what `slug` makes: nothing that could leave the
/// directory, and nothing a file system on either OS would refuse.
fn checked(id: &str) -> Result<&str> {
    let ok = !id.is_empty()
        && id.len() <= 80
        && id.chars().all(|c| c.is_alphanumeric() || c == '-')
        && !id.starts_with('-');
    if ok {
        Ok(id)
    } else {
        Err(FolioError::InvalidPath(format!("not a View id: {id}")))
    }
}

/// True when `key` is a single-valued top-level front-matter key in `text`, or is not there
/// at all. A list — `key: [a, b]` or `key:` over indented items — is not something a table
/// cell can honestly edit, and overwriting its first line would leave the rest behind.
pub fn is_scalar(text: &str, key: &str) -> bool {
    let Some(rest) = text.strip_prefix("---\n") else {
        return true;
    };
    let front = rest.split("\n---").next().unwrap_or_default();
    let lines: Vec<&str> = front.lines().collect();
    for (i, line) in lines.iter().enumerate() {
        let Some((k, v)) = line.split_once(':') else {
            continue;
        };
        if line.starts_with(char::is_whitespace) || k.trim() != key {
            continue;
        }
        if v.trim().starts_with('[') {
            return false;
        }
        return !lines
            .get(i + 1)
            .is_some_and(|next| next.starts_with(char::is_whitespace));
    }
    true
}

impl Folio {
    /// Every View in the Folio, by name.
    pub fn views(&self) -> Result<Vec<View>> {
        let mut out = Vec::new();
        let Ok(entries) = fs::read_dir(self.root().join(VIEWS_DIR)) else {
            return Ok(out);
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let Some(id) = name.strip_suffix(".yaml") else {
                continue;
            };
            if checked(id).is_err() {
                continue;
            }
            if let Some(view) = fs::read_to_string(entry.path())
                .ok()
                .and_then(|t| parse(id, &t))
            {
                out.push(view);
            }
        }
        out.sort_by_key(|v| v.name.to_lowercase());
        Ok(out)
    }

    /// Creates the View (empty `id`) or replaces the one with that id, and returns it.
    pub fn write_view(&self, mut view: View) -> Result<View> {
        view.name = view.name.trim().to_string();
        if view.name.is_empty() {
            return Err(FolioError::InvalidPath("a View needs a name".into()));
        }
        view.query = view.query.trim().to_string();
        view.columns = view
            .columns
            .iter()
            .map(|c| c.trim().to_string())
            .filter(|c| !c.is_empty() && c != "title")
            .fold(Vec::new(), |mut seen, c| {
                if !seen.contains(&c) {
                    seen.push(c);
                }
                seen
            });
        if view.id.is_empty() {
            let taken: Vec<String> = self.views()?.into_iter().map(|v| v.id).collect();
            view.id = slug(&view.name, &taken);
        }
        let dir = self.root().join(VIEWS_DIR);
        fs::create_dir_all(&dir)?;
        let path = dir.join(format!("{}.yaml", checked(&view.id)?));
        write_atomic(&path, to_yaml(&view).as_bytes())?;
        Ok(view)
    }

    pub fn delete_view(&self, id: &str) -> Result<()> {
        let path = self
            .root()
            .join(VIEWS_DIR)
            .join(format!("{}.yaml", checked(id)?));
        match fs::remove_file(path) {
            Ok(()) => Ok(()),
            // Already gone — deleted on the other machine and synced — is the outcome asked for.
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cast() -> View {
        View {
            id: "cast".into(),
            name: "Cast".into(),
            query: "type:character".into(),
            sort: "-words".into(),
            columns: vec!["role".into(), "wants".into()],
        }
    }

    #[test]
    fn a_view_file_round_trips() {
        let v = cast();
        assert_eq!(parse("cast", &to_yaml(&v)), Some(v));
    }

    #[test]
    fn quotes_and_phrases_survive_the_file() {
        let v = View {
            name: "The \"lost\" drafts".into(),
            query: "path:\"The Salt Road/bible\" \"exact phrase\" -status:done".into(),
            ..cast()
        };
        assert_eq!(parse("cast", &to_yaml(&v)), Some(v));
    }

    #[test]
    fn a_file_that_is_not_a_view_is_skipped() {
        assert_eq!(parse("x", "# just a comment\ncolour: red\n"), None);
        assert_eq!(parse("x", ""), None);
    }

    #[test]
    fn unknown_keys_are_dropped_and_columns_stop_at_the_next_key() {
        let text =
            "name: \"A\"\ncolumns:\n  - \"role\"\n  - \"role\"\nfuture: yes\nquery: \"type:x\"\n";
        let v = parse("a", text).unwrap();
        assert_eq!(v.columns, vec!["role"]);
        assert_eq!(v.query, "type:x");
        assert!(!to_yaml(&v).contains("future"));
    }

    #[test]
    fn slugs_are_file_names_and_do_not_collide() {
        assert_eq!(slug("Cast & Crew", &[]), "cast-crew");
        assert_eq!(slug("Cast", &["cast".into()]), "cast-2");
        assert_eq!(slug("***", &[]), "view");
    }

    #[test]
    fn an_id_cannot_leave_the_directory() {
        assert!(checked("cast-2").is_ok());
        for bad in ["", "../config", "a/b", "a.b", "-x", "a b"] {
            assert!(checked(bad).is_err(), "{bad:?} should be refused");
        }
    }

    #[test]
    fn a_list_is_not_a_cell() {
        let text = "---\nrole: lead\naliases: [A, B]\ntags:\n  - x\n  - y\nwants:\n---\nbody\n";
        assert!(is_scalar(text, "role"));
        assert!(is_scalar(text, "wants"));
        assert!(is_scalar(text, "not-there"));
        assert!(!is_scalar(text, "aliases"));
        assert!(!is_scalar(text, "tags"));
        assert!(is_scalar("no front matter\n", "role"));
    }
}
