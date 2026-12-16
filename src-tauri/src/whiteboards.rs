//! Whiteboards (WP-7.7): freeform canvases of ideas, Note cards, links and frames, each one a
//! plain `.svg` in a Project's `whiteboards/` folder.
//!
//! A Whiteboard is the user's content on the same footing as a diagram in `assets/` (ADR-004):
//! a complete picture that opens anywhere, carrying its own model one item per line in
//! `<metadata id="aml-diagram">`. What the model says is the webview's business
//! (`features/diagram/format.ts`); this module only keeps the file safe:
//!
//! - every path is checked to be `<Project>/whiteboards/<name>.svg` inside the Folio, so
//!   nothing else can be read, written, renamed or trashed through these commands;
//! - a write is atomic, and refused unless the file on disk is the one the caller last saw —
//!   the same guard a note has, because a Whiteboard saves itself and sync can change it
//!   underneath;
//! - nothing is made until the first write: naming a Whiteboard touches nothing.
//!
//! The one thing it does read out of a file is a Note card's `ref`, so that renaming a Note
//! carries its cards with it (`rewrite_refs`). Only those lines are rewritten; the rest of
//! the file is left byte for byte.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::folio::{is_ignored_name, mtime_ms, write_atomic, Folio, FolioError, Result};
use crate::project::MANIFEST;

/// The reserved folder in a Project that holds its Whiteboards. Like the story bible it is
/// about the book rather than in it: `project::documents` keeps it out of the Binder.
pub const WHITEBOARDS_DIR: &str = "whiteboards";
const EXT: &str = "svg";
const NAME_MAX: usize = 80;
const DEFAULT_NAME: &str = "Whiteboard";
const METADATA_OPEN: &str = "<metadata id=\"aml-diagram\"";
const METADATA_CLOSE: &str = "</metadata>";

/// A Whiteboard as a list shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardInfo {
    /// The file's name without `.svg`: what the user called it.
    pub name: String,
    /// Folio-relative path of the file.
    pub path: String,
    /// Milliseconds, as a note's is; 0 for a Whiteboard that has a name and no file yet.
    #[specta(type = specta_typescript::Number)]
    pub mtime: u64,
}

/// A Whiteboard's file: the whole SVG, and the mtime a later write has to name.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardFile {
    pub name: String,
    pub path: String,
    pub text: String,
    #[specta(type = specta_typescript::Number)]
    pub mtime: u64,
}

/// A name as it can be a file's on both macOS and Windows: no separators or reserved
/// characters, single spaces, nothing leading or trailing that Windows would strip, and not
/// one of the device names. `None` when nothing usable is left.
pub fn clean_name(raw: &str) -> Option<String> {
    let kept: String = raw
        .chars()
        .map(|c| {
            if c.is_control() || "/\\:*?\"<>|".contains(c) {
                ' '
            } else {
                c
            }
        })
        .collect();
    let joined = kept.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut name: String = joined
        .trim_start_matches(['.', ' '])
        .chars()
        .take(NAME_MAX)
        .collect();
    while name.ends_with('.') || name.ends_with(' ') {
        name.pop();
    }
    let upper = name.to_ascii_uppercase();
    let device = matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (upper.len() == 4
            && (upper.starts_with("COM") || upper.starts_with("LPT"))
            && upper.ends_with(|c: char| c.is_ascii_digit()));
    (!name.is_empty() && !device && !is_ignored_name(&format!("{name}.{EXT}"))).then_some(name)
}

/// The name a Whiteboard file goes by: its stem, when it is a `.svg` AML would show.
fn stem_of(file: &str) -> Option<&str> {
    if is_ignored_name(file) {
        return None;
    }
    let (stem, ext) = file.rsplit_once('.')?;
    (!stem.is_empty() && ext.eq_ignore_ascii_case(EXT)).then_some(stem)
}

fn info_of(path: &str, abs: &Path) -> Result<WhiteboardInfo> {
    let file = path.rsplit('/').next().unwrap_or(path);
    Ok(WhiteboardInfo {
        name: stem_of(file).unwrap_or(file).to_string(),
        path: path.to_string(),
        mtime: mtime_ms(&fs::metadata(abs)?),
    })
}

impl Folio {
    /// The folder a Project's Whiteboards live in, whether or not it exists yet. Refuses a
    /// folder that is not a Project: a Whiteboard belongs to one.
    fn whiteboards_dir(&self, project: &str) -> Result<PathBuf> {
        let project = project.trim_matches('/');
        let dir = self.resolve(project)?;
        if project.is_empty() || !dir.join(MANIFEST).is_file() {
            return Err(FolioError::InvalidPath(project.to_string()));
        }
        Ok(dir.join(WHITEBOARDS_DIR))
    }

    /// The absolute path for `path`, which must be exactly `<Project>/whiteboards/<name>.svg`.
    /// This is the only way any command here reaches the disk, so it is the whole of what
    /// they can touch.
    fn whiteboard_at(&self, path: &str) -> Result<PathBuf> {
        let bad = || FolioError::InvalidPath(path.to_string());
        if path.contains('\\') {
            return Err(bad());
        }
        let parts: Vec<&str> = path.split('/').collect();
        let [project @ .., folder, file] = parts.as_slice() else {
            return Err(bad());
        };
        // No empty, `.` or `..` segment anywhere: the shape is checked on the text, and
        // `resolve` is asked as well so the two can never disagree about where this is.
        if project.is_empty()
            || parts
                .iter()
                .any(|p| p.is_empty() || *p == "." || *p == "..")
            || *folder != WHITEBOARDS_DIR
            || stem_of(file).is_none()
        {
            return Err(bad());
        }
        let dir = self
            .whiteboards_dir(&project.join("/"))
            .map_err(|_| bad())?;
        let abs = self.resolve(path)?;
        if abs.parent() != Some(dir.as_path()) {
            return Err(bad());
        }
        // A link in the way (the folder or the file) could lead anywhere, and the text
        // check above cannot see where: nothing is read or written through one.
        let linked = |p: &Path| {
            fs::symlink_metadata(p)
                .map(|m| m.file_type().is_symlink())
                .unwrap_or(false)
        };
        if linked(&dir) || linked(&abs) {
            return Err(bad());
        }
        Ok(abs)
    }

    /// A Project's Whiteboards, by name. A Project that has never had one has no folder,
    /// and that is an empty list rather than an error.
    pub fn whiteboards(&self, project: &str) -> Result<Vec<WhiteboardInfo>> {
        let project = project.trim_matches('/');
        let dir = self.whiteboards_dir(project)?;
        let Ok(entries) = fs::read_dir(&dir) else {
            return Ok(Vec::new());
        };
        let mut out = Vec::new();
        for entry in entries.flatten() {
            let file = entry.file_name().to_string_lossy().to_string();
            let Some(stem) = stem_of(&file) else {
                continue;
            };
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            out.push(WhiteboardInfo {
                name: stem.to_string(),
                path: format!("{project}/{WHITEBOARDS_DIR}/{file}"),
                mtime: mtime_ms(&meta),
            });
        }
        out.sort_by(|a, b| {
            a.name
                .to_lowercase()
                .cmp(&b.name.to_lowercase())
                .then_with(|| a.name.cmp(&b.name))
        });
        Ok(out)
    }

    pub fn read_whiteboard(&self, path: &str) -> Result<WhiteboardFile> {
        let abs = self.whiteboard_at(path)?;
        if !abs.is_file() {
            return Err(FolioError::NotFound(path.to_string()));
        }
        let text = fs::read_to_string(&abs).map_err(|_| FolioError::NotText(path.to_string()))?;
        let info = info_of(path, &abs)?;
        Ok(WhiteboardFile {
            name: info.name,
            path: info.path,
            text,
            mtime: info.mtime,
        })
    }

    /// Writes a Whiteboard atomically, and only over the file the caller holds.
    ///
    /// `expected` is the mtime the caller last saw, or `None` for a Whiteboard that has no
    /// file yet. Anything else on disk — a newer file from sync, a file where none was
    /// expected, no file where one was — is a `Conflict` and nothing is written: the caller
    /// reloads, or asks. The folder is made here, on the first write, and never before.
    pub fn write_whiteboard(
        &self,
        path: &str,
        text: &str,
        expected: Option<u64>,
    ) -> Result<WhiteboardInfo> {
        let abs = self.whiteboard_at(path)?;
        let disk = fs::metadata(&abs).ok().map(|m| mtime_ms(&m));
        if disk != expected {
            return Err(FolioError::Conflict {
                disk_mtime: disk.unwrap_or(0),
            });
        }
        if let Some(parent) = abs.parent() {
            fs::create_dir_all(parent)?;
        }
        write_atomic(&abs, text.as_bytes())?;
        info_of(path, &abs)
    }

    /// A free name for a new Whiteboard in `project`, and the path it will have: `name`
    /// cleaned for both file systems, then `name 2`, `name 3`… until nothing on disk has it.
    /// Nothing is created — not the file, not the folder — until the first write.
    pub fn name_whiteboard(&self, project: &str, name: &str) -> Result<WhiteboardInfo> {
        let project = project.trim_matches('/');
        self.whiteboards_dir(project)?;
        let base = clean_name(name).unwrap_or_else(|| DEFAULT_NAME.to_string());
        let taken: Vec<String> = self
            .whiteboards(project)?
            .into_iter()
            .map(|w| w.name.to_lowercase())
            .collect();
        let mut n = 1;
        let free = loop {
            let candidate = if n == 1 {
                base.clone()
            } else {
                format!("{base} {n}")
            };
            if !taken.contains(&candidate.to_lowercase()) {
                break candidate;
            }
            n += 1;
        };
        Ok(WhiteboardInfo {
            path: format!("{project}/{WHITEBOARDS_DIR}/{free}.{EXT}"),
            name: free,
            mtime: 0,
        })
    }

    /// Renames a Whiteboard where it is. A name already taken is `AlreadyExists`; changing
    /// only the capitals of its own name is not a clash with itself.
    pub fn rename_whiteboard(&self, path: &str, name: &str) -> Result<WhiteboardInfo> {
        let abs = self.whiteboard_at(path)?;
        if !abs.is_file() {
            return Err(FolioError::NotFound(path.to_string()));
        }
        let name = clean_name(name).ok_or_else(|| FolioError::InvalidPath(name.to_string()))?;
        let (dir, _) = path.rsplit_once('/').unwrap_or(("", path));
        let to = format!("{dir}/{name}.{EXT}");
        if to == path {
            return info_of(path, &abs);
        }
        let target = self.whiteboard_at(&to)?;
        // Asked of the folder's listing rather than of the file system, so the answer is the
        // same on a disk that tells capitals apart as on the two that do not.
        let project = dir.strip_suffix(WHITEBOARDS_DIR).unwrap_or(dir);
        let taken = self
            .whiteboards(project)?
            .iter()
            .any(|w| w.path != path && w.name.to_lowercase() == name.to_lowercase());
        if taken {
            return Err(FolioError::AlreadyExists(to));
        }
        fs::rename(&abs, &target)?;
        info_of(&to, &target)
    }

    /// Moves a Whiteboard to the OS Trash. Never a hard delete.
    pub fn trash_whiteboard(&self, path: &str) -> Result<()> {
        self.trash_whiteboard_with(path, &|abs| {
            trash::delete(abs).map_err(|e| FolioError::Io(e.to_string()))
        })
    }

    /// [`Folio::trash_whiteboard`], with the step that takes the file away handed in: the
    /// tests cannot ask a build machine for a Trash.
    pub(crate) fn trash_whiteboard_with(
        &self,
        path: &str,
        discard: &dyn Fn(&Path) -> Result<()>,
    ) -> Result<()> {
        let abs = self.whiteboard_at(path)?;
        if !abs.is_file() {
            return Err(FolioError::NotFound(path.to_string()));
        }
        discard(&abs)
    }

    /// Carries a rename into the Project's Whiteboards: every Note card whose `ref` names
    /// `from` — or something under it, when a part was renamed — names `to` instead. Both
    /// are Project-relative, as a `ref` is. Returns how many files were rewritten; a file
    /// with no such card is not written at all.
    pub fn follow_rename_in_whiteboards(&self, project: &str, from: &str, to: &str) -> Result<u32> {
        let (from, to) = (from.trim_matches('/'), to.trim_matches('/'));
        if from.is_empty() || to.is_empty() || from == to {
            return Ok(0);
        }
        let mut rewritten = 0;
        for board in self.whiteboards(project)? {
            // One that cannot be reached (a link, say) is left as it is, and the rest follow.
            let Ok(abs) = self.whiteboard_at(&board.path) else {
                continue;
            };
            // A file that is not text carries no model, and so no cards to follow.
            let Ok(svg) = fs::read_to_string(&abs) else {
                continue;
            };
            if let Some(next) = rewrite_refs(&svg, from, to) {
                write_atomic(&abs, next.as_bytes())?;
                rewritten += 1;
            }
        }
        Ok(rewritten)
    }
}

/* ---------------- the one thing read out of the model: a card's `ref` ---------------- */

/// `path` after `from` became `to`, or `None` when the rename does not concern it.
fn remap(path: &str, from: &str, to: &str) -> Option<String> {
    if path == from {
        return Some(to.to_string());
    }
    path.strip_prefix(from)
        .filter(|rest| rest.starts_with('/'))
        .map(|rest| format!("{to}{rest}"))
}

fn unescape_xml(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn escape_xml(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// A value as the model writes one: `format.ts::quote`.
fn quote(value: &str) -> String {
    format!(
        "\"{}\"",
        value
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('\n', "\\n")
    )
}

/// `format.ts::unquote`, for a value that is quoted.
fn unquote(raw: &str) -> String {
    let inner = raw.strip_prefix('"').unwrap_or(raw);
    let inner = inner.strip_suffix('"').unwrap_or(inner);
    let mut out = String::with_capacity(inner.len());
    let mut chars = inner.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some('n') => out.push('\n'),
                Some(other) => out.push(other),
                None => {}
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// Where the value of the field `key` sits in one record of the model, as byte offsets.
///
/// The same walk `format.ts::fields` makes — `key=value` pairs, a quoted value kept whole —
/// so a `ref="…"` that is only text inside somebody's label is never mistaken for the field.
fn field_span(line: &str, key: &str) -> Option<(usize, usize)> {
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i] == b' ' {
            i += 1;
        }
        let eq = i + line[i..].find('=')?;
        let name = line[i..eq].trim();
        i = eq + 1;
        let start = i;
        if bytes.get(i) == Some(&b'"') {
            i += 1;
            while i < bytes.len() {
                match bytes[i] {
                    b'\\' => i += 2,
                    b'"' => break,
                    _ => i += 1,
                }
            }
            i = (i + 1).min(bytes.len());
        } else {
            while i < bytes.len() && bytes[i] != b' ' {
                i += 1;
            }
        }
        if name == key {
            return Some((start, i));
        }
    }
    None
}

/// One line of the model with its `ref` following the rename, or `None` to leave it alone.
fn rewrite_line(line: &str, from: &str, to: &str) -> Option<String> {
    if !line.trim_start().starts_with("node ") {
        return None;
    }
    // The block is XML-escaped as a whole on the way out, so it is read the same way.
    let plain = unescape_xml(line);
    let record = plain.find("node ")? + "node ".len();
    let (start, end) = field_span(&plain[record..], "ref")?;
    let (start, end) = (record + start, record + end);
    let next = remap(&unquote(&plain[start..end]), from, to)?;
    Some(escape_xml(&format!(
        "{}{}{}",
        &plain[..start],
        quote(&next),
        &plain[end..]
    )))
}

/// A Whiteboard's SVG with every `ref` that names `from` (or lies under it) renamed to `to`,
/// or `None` when nothing in it does. Only the model's own lines change; the picture — which
/// shows a Note's title as it was last baked — is redrawn the next time AML saves the file.
pub fn rewrite_refs(svg: &str, from: &str, to: &str) -> Option<String> {
    let open = svg.find(METADATA_OPEN)?;
    let start = open + svg[open..].find('>')? + 1;
    let end = start + svg[start..].find(METADATA_CLOSE)?;
    let mut changed = false;
    let lines: Vec<String> = svg[start..end]
        .split('\n')
        .map(|line| match rewrite_line(line, from, to) {
            Some(next) => {
                changed = true;
                next
            }
            None => line.to_string(),
        })
        .collect();
    changed.then(|| format!("{}{}{}", &svg[..start], lines.join("\n"), &svg[end..]))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    fn folio_with_a_project() -> (tempfile::TempDir, Folio) {
        let dir = tempfile::tempdir().unwrap();
        let folio = Folio::create(dir.path(), Some("Writing")).unwrap();
        folio.create_project("Book", "Book").unwrap();
        folio
            .write_note("Book/part one/01 Arrival.md", "One two three.\n", None)
            .unwrap();
        folio
            .write_note("Loose/notes.md", "Elsewhere.\n", None)
            .unwrap();
        (dir, folio)
    }

    fn board(lines: &[&str]) -> String {
        let model: Vec<String> = ["aml-diagram 1", "board 1", "size w=320 h=240"]
            .iter()
            .chain(lines)
            .map(|l| escape_xml(l))
            .collect();
        format!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\"><metadata id=\"aml-diagram\">\n{}\n</metadata><text>01 Arrival</text></svg>",
            model.join("\n")
        )
    }

    /// Every file under the Folio, so a test can say that nothing at all was written.
    fn files(root: &Path) -> Vec<String> {
        fn walk(dir: &Path, root: &Path, out: &mut Vec<String>) {
            for entry in fs::read_dir(dir).unwrap().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    walk(&path, root, out);
                } else {
                    out.push(
                        path.strip_prefix(root)
                            .unwrap()
                            .to_string_lossy()
                            .replace('\\', "/"),
                    );
                }
            }
        }
        let mut out = Vec::new();
        walk(root, root, &mut out);
        out.sort();
        out
    }

    #[test]
    fn nothing_is_made_until_the_first_write() {
        let (_dir, folio) = folio_with_a_project();
        assert!(folio.whiteboards("Book").unwrap().is_empty());

        let named = folio
            .name_whiteboard("Book", "  Act two: what if?  ")
            .unwrap();
        assert_eq!(named.name, "Act two what if");
        assert_eq!(named.path, "Book/whiteboards/Act two what if.svg");
        assert_eq!(named.mtime, 0);
        // A name is only a name: no folder, no file, nothing listed.
        assert!(!folio.root().join("Book/whiteboards").exists());
        assert!(folio.whiteboards("Book").unwrap().is_empty());

        let written = folio
            .write_whiteboard(&named.path, &board(&[]), None)
            .unwrap();
        assert!(folio
            .root()
            .join("Book/whiteboards/Act two what if.svg")
            .is_file());
        assert!(written.mtime > 0);
        assert_eq!(folio.whiteboards("Book").unwrap(), vec![written]);

        // The next one of the same name is the next free name, whatever its capitals.
        let second = folio.name_whiteboard("Book", "ACT TWO WHAT IF").unwrap();
        assert_eq!(second.name, "ACT TWO WHAT IF 2");
        // A name with nothing usable in it still gets one.
        assert_eq!(
            folio.name_whiteboard("Book", " /// ").unwrap().name,
            "Whiteboard"
        );
        assert_eq!(
            folio.name_whiteboard("Book", "con").unwrap().name,
            "Whiteboard"
        );
    }

    #[test]
    fn the_paths_the_commands_accept_cannot_leave_the_whiteboards_folder() {
        let (_dir, folio) = folio_with_a_project();
        let good = "Book/whiteboards/Ideas.svg";
        folio.write_whiteboard(good, &board(&[]), None).unwrap();
        fs::write(folio.root().join("Book/whiteboards/plain.txt"), "x").unwrap();
        fs::create_dir_all(folio.root().join("Book/whiteboards/deeper")).unwrap();
        fs::write(folio.root().join("Book/whiteboards/deeper/a.svg"), "x").unwrap();
        fs::write(folio.root().join("Book/part one/pic.svg"), "x").unwrap();
        let before = files(folio.root());
        let outside = folio.root().parent().unwrap().join("escaped.svg");

        let bad = [
            "",
            "Ideas.svg",
            "whiteboards/Ideas.svg",
            "Book/Ideas.svg",
            "Book/part one/01 Arrival.md",
            "Book/part one/pic.svg",
            "Book/whiteboards/plain.txt",
            "Book/whiteboards/Ideas",
            "Book/whiteboards/.svg",
            "Book/whiteboards/.hidden.svg",
            "Book/whiteboards/deeper/a.svg",
            "Book/whiteboards/../part one/01 Arrival.md",
            "Book/whiteboards/../../escaped.svg",
            "Book/whiteboards/./Ideas.svg",
            "Book//whiteboards/Ideas.svg",
            "Book/whiteboards//Ideas.svg",
            "Book\\whiteboards\\Ideas.svg",
            "../escaped.svg",
            "/Book/whiteboards/Ideas.svg",
            "/tmp/whiteboards/Ideas.svg",
            ".aml/whiteboards/Ideas.svg",
            // Not a Project: a Whiteboard belongs to one.
            "Loose/whiteboards/Ideas.svg",
            "Book/part one/whiteboards/Ideas.svg",
            // A Syncthing conflict copy is not a Whiteboard of its own.
            "Book/whiteboards/Ideas.sync-conflict-20261216-101112-ABC2DEF.svg",
            "Book/Whiteboards/Ideas.svg",
        ];
        let discarded = RefCell::new(Vec::<PathBuf>::new());
        let record = |abs: &Path| -> Result<()> {
            discarded.borrow_mut().push(abs.to_path_buf());
            Ok(())
        };
        for path in bad {
            let invalid = |r: Result<()>| matches!(r, Err(FolioError::InvalidPath(_)));
            assert!(
                invalid(folio.read_whiteboard(path).map(|_| ())),
                "read {path}"
            );
            assert!(
                invalid(folio.write_whiteboard(path, "x", None).map(|_| ())),
                "write {path}"
            );
            assert!(
                invalid(folio.rename_whiteboard(path, "Other").map(|_| ())),
                "rename {path}"
            );
            assert!(
                invalid(folio.trash_whiteboard_with(path, &record)),
                "trash {path}"
            );
        }
        // A new name cannot walk anywhere either: it is cleaned into a plain file name.
        let renamed = folio.rename_whiteboard(good, "../../escaped").unwrap();
        assert_eq!(renamed.path, "Book/whiteboards/escaped.svg");
        folio.rename_whiteboard(&renamed.path, "Ideas").unwrap();
        // Nor can the Project a list or a name is asked for.
        for project in ["", "..", "Loose", "Book/..", "/tmp", ".aml"] {
            assert!(folio.whiteboards(project).is_err(), "list {project}");
            assert!(
                folio.name_whiteboard(project, "x").is_err(),
                "name {project}"
            );
            assert!(
                folio
                    .follow_rename_in_whiteboards(project, "a.md", "b.md")
                    .is_err(),
                "follow {project}"
            );
        }

        assert_eq!(files(folio.root()), before);
        assert!(discarded.borrow().is_empty());
        assert!(!outside.exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_link_in_the_way_is_never_followed() {
        let (dir, folio) = folio_with_a_project();
        let outside = dir.path().parent().unwrap().join("aml-wb-outside");
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.svg"), "secret").unwrap();
        // The folder is a link to somewhere else.
        std::os::unix::fs::symlink(&outside, folio.root().join("Book/whiteboards")).unwrap();
        let path = "Book/whiteboards/secret.svg";
        assert!(matches!(
            folio.read_whiteboard(path),
            Err(FolioError::InvalidPath(_))
        ));
        assert!(matches!(
            folio.write_whiteboard("Book/whiteboards/new.svg", "x", None),
            Err(FolioError::InvalidPath(_))
        ));
        assert!(!outside.join("new.svg").exists());
        fs::remove_file(folio.root().join("Book/whiteboards")).unwrap();
        // The file is a link to somewhere else.
        fs::create_dir_all(folio.root().join("Book/whiteboards")).unwrap();
        std::os::unix::fs::symlink(outside.join("secret.svg"), folio.root().join(path)).unwrap();
        assert!(matches!(
            folio.write_whiteboard(path, "x", Some(1)),
            Err(FolioError::InvalidPath(_))
        ));
        assert_eq!(
            fs::read_to_string(outside.join("secret.svg")).unwrap(),
            "secret"
        );
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn a_write_against_a_stale_mtime_is_refused_and_nothing_on_disk_changes() {
        let (_dir, folio) = folio_with_a_project();
        let path = "Book/whiteboards/Ideas.svg";
        let first = folio.write_whiteboard(path, "one", None).unwrap();

        // Somebody else's write lands: the file is no longer the one we hold.
        let abs = folio.root().join(path);
        fs::write(&abs, "theirs").unwrap();
        let moved = filetime_bump(&abs, first.mtime);

        let stale = folio.write_whiteboard(path, "mine", Some(first.mtime));
        assert!(
            matches!(stale, Err(FolioError::Conflict { disk_mtime }) if disk_mtime == moved),
            "{stale:?}"
        );
        assert_eq!(fs::read_to_string(&abs).unwrap(), "theirs");
        assert_eq!(mtime_ms(&fs::metadata(&abs).unwrap()), moved);

        // A file where the caller expected none is the same refusal…
        let unexpected = folio.write_whiteboard(path, "mine", None);
        assert!(matches!(unexpected, Err(FolioError::Conflict { .. })));
        assert_eq!(fs::read_to_string(&abs).unwrap(), "theirs");
        // …and so is no file where the caller holds one: it was trashed on the other machine.
        let gone = folio.write_whiteboard("Book/whiteboards/Gone.svg", "mine", Some(42));
        assert!(matches!(gone, Err(FolioError::Conflict { disk_mtime: 0 })));
        assert!(!folio.root().join("Book/whiteboards/Gone.svg").exists());
        // No temp file is left behind by a refusal.
        assert_eq!(folio.whiteboards("Book").unwrap().len(), 1);
        assert_eq!(fs::read_dir(abs.parent().unwrap()).unwrap().count(), 1);

        // With the mtime that is there, the write goes through and reports the new one.
        let read = folio.read_whiteboard(path).unwrap();
        assert_eq!(read.text, "theirs");
        let next = folio
            .write_whiteboard(path, "mine", Some(read.mtime))
            .unwrap();
        assert_eq!(fs::read_to_string(&abs).unwrap(), "mine");
        assert_eq!(next.mtime, mtime_ms(&fs::metadata(&abs).unwrap()));
    }

    /// Makes sure the file's mtime is not the one given, whatever the clock's resolution,
    /// and returns what it now is.
    fn filetime_bump(abs: &Path, not: u64) -> u64 {
        let file = fs::OpenOptions::new().write(true).open(abs).unwrap();
        let later = std::time::UNIX_EPOCH + std::time::Duration::from_millis(not + 5_000);
        file.set_modified(later).unwrap();
        drop(file);
        let now = mtime_ms(&fs::metadata(abs).unwrap());
        assert_ne!(now, not);
        now
    }

    #[test]
    fn whiteboards_are_not_in_the_binder_and_add_nothing_to_the_words() {
        let (_dir, folio) = folio_with_a_project();
        let facts = HashMap::from([
            (
                "Book/part one/01 Arrival.md".to_string(),
                crate::project::NoteCard {
                    words: 3,
                    ..Default::default()
                },
            ),
            (
                "Book/whiteboards/stray.md".to_string(),
                crate::project::NoteCard {
                    words: 500,
                    ..Default::default()
                },
            ),
        ]);
        let before = folio.project("Book", &facts).unwrap();

        folio
            .write_whiteboard("Book/whiteboards/Ideas.svg", &board(&[]), None)
            .unwrap();
        // Even a note that somehow ends up in the folder is not a document of the book.
        fs::write(folio.root().join("Book/whiteboards/stray.md"), "a b c d e").unwrap();

        let after = folio.project("Book", &facts).unwrap();
        assert_eq!(after.binder, before.binder);
        let rels: Vec<&str> = after.binder.iter().map(|i| i.rel.as_str()).collect();
        assert_eq!(rels, ["part one", "part one/01 Arrival.md"]);
        assert_eq!(after.binder.iter().map(|i| i.words).sum::<u32>(), 3);

        // Only the Project's own `whiteboards/` is reserved: a part of that name deeper in
        // the book is a part like any other.
        folio
            .write_note("Book/part one/whiteboards/scene.md", "x\n", None)
            .unwrap();
        let nested = folio.project("Book", &facts).unwrap();
        assert!(nested
            .binder
            .iter()
            .any(|i| i.rel == "part one/whiteboards/scene.md"));
    }

    #[test]
    fn renaming_a_note_rewrites_the_refs_that_name_it_and_nothing_else() {
        let (_dir, folio) = folio_with_a_project();
        let path = "Book/whiteboards/Ideas.svg";
        let svg = board(&[
            "node id=n1 kind=idea x=0 y=0 w=168 h=40 tone=yellow text=\"see ref=\" ref=\"decoy\"",
            "node id=n2 kind=card x=0 y=80 w=188 h=60 tone=neutral text=\"01 Arrival\" ref=\"part one/01 Arrival.md\" sub=\"She arrives\"",
            "node id=n3 kind=card x=0 y=160 w=188 h=60 tone=neutral text=\"R&D <notes>\" ref=\"part one/R&D \\\"notes\\\".md\"",
            "node id=n4 kind=card x=0 y=240 w=188 h=60 tone=neutral text=\"Other\" ref=\"part one extra/01 Arrival.md\"",
            "edge id=e1 from=n1 to=n2 kind=leads tone=neutral label=\"ref=\\\"part one/01 Arrival.md\\\"\"",
        ]);
        folio.write_whiteboard(path, &svg, None).unwrap();
        let untouched = "Book/whiteboards/Other.svg";
        let other = board(&["node id=n1 kind=idea x=0 y=0 w=168 h=40 tone=blue text=\"alone\""]);
        let other_info = folio.write_whiteboard(untouched, &other, None).unwrap();

        // One note renamed: its card follows; a path that merely starts the same does not.
        assert_eq!(
            folio
                .follow_rename_in_whiteboards(
                    "Book",
                    "part one/01 Arrival.md",
                    "part one/01 Landfall.md"
                )
                .unwrap(),
            1
        );
        let now = folio.read_whiteboard(path).unwrap().text;
        assert_eq!(
            now,
            svg.replacen(
                "ref=\"part one/01 Arrival.md\" sub",
                "ref=\"part one/01 Landfall.md\" sub",
                1
            )
        );
        // The label that only talks about a ref, and the decoy, are as they were written.
        assert!(now.contains("text=\"see ref=\" ref=\"decoy\""));
        assert!(now.contains("label=\"ref=\\\"part one/01 Arrival.md\\\"\""));
        assert!(now.contains("ref=\"part one extra/01 Arrival.md\""));

        // A part renamed: everything under it follows, escaping intact.
        assert_eq!(
            folio
                .follow_rename_in_whiteboards("Book", "part one", "Act <one> & only")
                .unwrap(),
            1
        );
        let now = folio.read_whiteboard(path).unwrap().text;
        assert!(
            now.contains("ref=\"Act &lt;one&gt; &amp; only/01 Landfall.md\" sub=\"She arrives\"")
        );
        assert!(now.contains("ref=\"Act &lt;one&gt; &amp; only/R&amp;D \\\"notes\\\".md\""));
        assert!(now.contains("ref=\"part one extra/01 Arrival.md\""));
        // The picture is not the model: it is redrawn when AML next saves the file.
        assert!(now.ends_with("</metadata><text>01 Arrival</text></svg>"));

        // A Whiteboard with no such card is not written at all.
        let after = folio.read_whiteboard(untouched).unwrap();
        assert_eq!(after.text, other);
        assert_eq!(after.mtime, other_info.mtime);
        // Nothing to follow is nothing to do.
        assert_eq!(
            folio
                .follow_rename_in_whiteboards("Book", "nowhere.md", "x.md")
                .unwrap(),
            0
        );
        assert_eq!(
            folio
                .follow_rename_in_whiteboards("Book", "a.md", "a.md")
                .unwrap(),
            0
        );
    }

    #[test]
    fn a_file_that_is_not_a_whiteboard_is_left_exactly_alone_by_a_rename() {
        assert_eq!(
            rewrite_refs("<svg><text>ref=\"a.md\"</text></svg>", "a.md", "b.md"),
            None
        );
        // An unknown record that happens to carry a ref is not a card.
        let svg = board(&["shape id=s1 ref=\"a.md\""]);
        assert_eq!(rewrite_refs(&svg, "a.md", "b.md"), None);
    }

    #[test]
    fn a_whiteboard_is_renamed_in_place_and_trashed_never_deleted() {
        let (_dir, folio) = folio_with_a_project();
        let ideas = folio
            .write_whiteboard("Book/whiteboards/Ideas.svg", "a", None)
            .unwrap();
        folio
            .write_whiteboard("Book/whiteboards/Quest map.svg", "b", None)
            .unwrap();
        // Hidden, half-written and set-aside files are not Whiteboards.
        let dir = folio.root().join("Book/whiteboards");
        fs::write(dir.join(".DS_Store"), "x").unwrap();
        fs::write(dir.join("notes.txt"), "x").unwrap();
        fs::write(
            dir.join("Ideas.sync-conflict-20261216-101112-ABC2DEF.svg"),
            "x",
        )
        .unwrap();
        let names: Vec<String> = folio
            .whiteboards("Book")
            .unwrap()
            .into_iter()
            .map(|w| w.name)
            .collect();
        assert_eq!(names, ["Ideas", "Quest map"]);

        let taken = folio.rename_whiteboard(&ideas.path, "quest MAP");
        assert!(matches!(taken, Err(FolioError::AlreadyExists(_))));
        assert!(matches!(
            folio.rename_whiteboard(&ideas.path, " .. "),
            Err(FolioError::InvalidPath(_))
        ));
        let renamed = folio.rename_whiteboard(&ideas.path, "Act two").unwrap();
        assert_eq!(renamed.path, "Book/whiteboards/Act two.svg");
        assert_eq!(folio.read_whiteboard(&renamed.path).unwrap().text, "a");
        assert!(matches!(
            folio.read_whiteboard(&ideas.path),
            Err(FolioError::NotFound(_))
        ));
        // Its own name in other capitals is a rename, not a clash.
        let recased = folio.rename_whiteboard(&renamed.path, "ACT TWO").unwrap();
        assert_eq!(recased.name, "ACT TWO");

        let discarded = RefCell::new(Vec::<PathBuf>::new());
        folio
            .trash_whiteboard_with(&recased.path, &|abs| {
                discarded.borrow_mut().push(abs.to_path_buf());
                Ok(())
            })
            .unwrap();
        assert_eq!(*discarded.borrow(), vec![dir.join("ACT TWO.svg")]);
        assert!(matches!(
            folio.trash_whiteboard_with("Book/whiteboards/Never.svg", &|_| Ok(())),
            Err(FolioError::NotFound(_))
        ));
    }
}
