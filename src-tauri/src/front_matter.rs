//! Editing a note's YAML front matter from Rust, line-wise.
//!
//! The Corkboard writes a synopsis, a label or a status onto a note that is not open in the
//! editor, so the change cannot go through the editor's document. It goes through here
//! instead, and the rule is that it touches one line: everything the user wrote — key order,
//! comments, quoting style, block scalars — is left exactly as it was. Reformatting someone's
//! front matter because they typed a synopsis would be a silent rewrite of their file.

/// A value that needs quoting to survive a round trip through YAML.
fn needs_quoting(value: &str) -> bool {
    value.is_empty()
        || value.trim() != value
        || value.contains(": ")
        || value.ends_with(':')
        || value.contains('#')
        || value.contains('\n')
        || value.starts_with([
            '"', '\'', '[', '{', '-', '*', '&', '!', '|', '>', '%', '@', '`',
        ])
        || matches!(
            value.to_lowercase().as_str(),
            "true" | "false" | "null" | "yes" | "no" | "on" | "off" | "~"
        )
}

fn emit(key: &str, value: &str) -> String {
    if needs_quoting(value) {
        format!(
            "{key}: \"{}\"",
            value
                .replace('\\', "\\\\")
                .replace('"', "\\\"")
                .replace('\n', "\\n")
        )
    } else {
        format!("{key}: {value}")
    }
}

/// The front matter block and the body, or `None` when the note has no front matter.
fn split(text: &str) -> Option<(&str, &str)> {
    let rest = text.strip_prefix("---\n")?;
    let end = rest.find("\n---")?;
    let after = &rest[end + 4..];
    let body = after
        .strip_prefix("\r\n")
        .or_else(|| after.strip_prefix('\n'));
    Some((&rest[..end], body.unwrap_or(after)))
}

/// True when `line` is the top-level `key:` line (not a nested one, not a list item).
fn is_key_line(line: &str, key: &str) -> bool {
    !line.starts_with(char::is_whitespace)
        && line
            .split_once(':')
            .is_some_and(|(k, _)| k.trim() == key && !k.trim_start().starts_with('-'))
}

/// Sets each `(key, value)` in the note's front matter: an empty value removes the key, and
/// a key that is not there yet is appended. Returns the whole note text.
pub fn set_keys(text: &str, pairs: &[(&str, &str)]) -> String {
    let (front, body) = match split(text) {
        Some(parts) => parts,
        // Nothing to set and nothing to set it in: leave the note alone rather than giving
        // it a front-matter block it never had.
        None if pairs.iter().all(|(_, v)| v.trim().is_empty()) => return text.to_string(),
        None => ("", text),
    };

    let mut lines: Vec<String> = front.lines().map(str::to_string).collect();
    for (key, value) in pairs {
        let value = value.trim();
        match (span(&lines, key), value.is_empty()) {
            // The whole of the old value goes, however many lines it ran to: what was left of
            // a folded synopsis would be read as the end of the new one.
            (Some(at), true) => drop(lines.drain(at)),
            (Some(at), false) => drop(lines.splice(at, [emit(key, value)])),
            (None, true) => {}
            (None, false) => lines.push(emit(key, value)),
        }
    }

    if lines.is_empty() {
        return body.to_string();
    }
    format!("---\n{}\n---\n{}", lines.join("\n"), body)
}

/// Reads one top-level key, unquoted. Empty when it is not set.
pub fn get_key(text: &str, key: &str) -> String {
    let Some((front, _)) = split(text) else {
        return String::new();
    };
    front
        .lines()
        .find(|l| is_key_line(l, key))
        .and_then(|l| l.split_once(':'))
        .map(|(_, v)| unquote(v))
        .unwrap_or_default()
}

/// The key's line and every line that continues it, as a range of `lines`. A block list may
/// sit under its key without indentation, which YAML allows and people write.
fn span(lines: &[String], key: &str) -> Option<std::ops::Range<usize>> {
    let at = lines.iter().position(|l| is_key_line(l, key))?;
    let bare = lines[at]
        .split_once(':')
        .is_some_and(|(_, v)| v.trim().is_empty());
    let mut end = at + 1;
    for (i, l) in lines.iter().enumerate().skip(at + 1) {
        // A blank line belongs to the value only if the value goes on after it.
        if l.trim().is_empty() {
            continue;
        }
        if !(l.starts_with(char::is_whitespace) || (bare && (l.starts_with("- ") || l == "-"))) {
            break;
        }
        end = i + 1;
    }
    Some(at..end)
}

/// One item of a list, quoted only when YAML would otherwise misread it.
///
/// The index reads an item back by taking its quotes off and nothing more — it does not
/// undo escapes — so the quote that needs no escaping is the one chosen: single quotes
/// unless the item has an apostrophe in it. Only an item that must be quoted *and* holds
/// both kinds of quote is escaped, and that one the index will show with its backslashes.
fn item(value: &str) -> String {
    if !needs_quoting(value) && !value.contains([',', '[', ']', '{', '}']) {
        value.to_string()
    } else if !value.contains('\'') {
        format!("'{value}'")
    } else {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    }
}

/// Sets `key` to a list of values, as `key: [a, b]`: an empty list removes the key, and a
/// key that is not there yet is appended. Like `set_keys` it touches that key and nothing
/// else. Returns the whole note text.
///
/// A list with a comma inside one of its items is written one item per line instead. The
/// flow form would be valid YAML with the item quoted, but the index splits a flow list at
/// every comma, quoted or not, and what is written here has to come back from the index as
/// it went in.
pub fn set_list(text: &str, key: &str, values: &[String]) -> String {
    let items: Vec<String> = values
        .iter()
        .map(|v| v.replace(['\r', '\n'], " ").trim().to_string())
        .filter(|v| !v.is_empty())
        .collect();
    let (front, body) = match split(text) {
        Some(parts) => parts,
        None if items.is_empty() => return text.to_string(),
        None => ("", text),
    };

    let mut written: Vec<String> = Vec::new();
    if items.iter().any(|i| i.contains(',')) {
        written.push(format!("{key}:"));
        written.extend(items.iter().map(|i| format!("  - {}", item(i))));
    } else if !items.is_empty() {
        let list: Vec<String> = items.iter().map(|i| item(i)).collect();
        written.push(format!("{key}: [{}]", list.join(", ")));
    }

    let mut lines: Vec<String> = front.lines().map(str::to_string).collect();
    match span(&lines, key) {
        Some(range) => {
            lines.splice(range, written);
        }
        None => lines.extend(written),
    }

    if lines.is_empty() {
        return body.to_string();
    }
    format!("---\n{}\n---\n{}", lines.join("\n"), body)
}

/// Reads one top-level key as a list: a flow list, a block list, or a single value, which
/// is a list of one. Empty when it is not set.
pub fn get_list(text: &str, key: &str) -> Vec<String> {
    let Some((front, _)) = split(text) else {
        return Vec::new();
    };
    let lines: Vec<String> = front.lines().map(str::to_string).collect();
    let Some(range) = span(&lines, key) else {
        return Vec::new();
    };
    let value = lines[range.start]
        .split_once(':')
        .map(|(_, v)| v.trim())
        .unwrap_or_default();
    let items: Vec<String> = if value.is_empty() {
        lines[range.start + 1..range.end]
            .iter()
            .filter_map(|l| l.trim().strip_prefix("- "))
            .map(unquote)
            .collect()
    } else if let Some(inner) = value.strip_prefix('[').and_then(|v| v.strip_suffix(']')) {
        split_flow(inner)
    } else {
        vec![unquote(value)]
    };
    items.into_iter().filter(|i| !i.is_empty()).collect()
}

/// The items of a flow list. A comma inside quotes belongs to its item, and a quote only
/// opens an item at its start — anywhere else it is an ordinary character.
pub(crate) fn split_flow(inner: &str) -> Vec<String> {
    let mut items = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut chars = inner.chars().peekable();
    while let Some(c) = chars.next() {
        match quote {
            Some('"') if c == '\\' => {
                current.push(c);
                current.extend(chars.next());
            }
            Some('\'') if c == '\'' && chars.peek() == Some(&'\'') => {
                current.push_str("''");
                chars.next();
            }
            Some(q) => {
                current.push(c);
                if c == q {
                    quote = None;
                }
            }
            None if c == ',' => items.push(unquote(&std::mem::take(&mut current))),
            None => {
                if (c == '"' || c == '\'') && current.trim().is_empty() {
                    quote = Some(c);
                }
                current.push(c);
            }
        }
    }
    items.push(unquote(&current));
    items
}

/// Strips matching quotes and the escapes AML writes.
pub fn unquote(raw: &str) -> String {
    let t = raw.trim();
    if t.len() >= 2
        && ((t.starts_with('"') && t.ends_with('"')) || (t.starts_with('\'') && t.ends_with('\'')))
    {
        let inner = &t[1..t.len() - 1];
        if t.starts_with('\'') {
            return inner.replace("''", "'");
        }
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
    } else {
        t.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sets_a_key_and_leaves_every_other_line_alone() {
        let note = "---\ntype: scene\n# what this is for\nstatus: drafting\naliases: [a, b]\n---\n\n# Arrival\n\nText.\n";
        let out = set_keys(note, &[("synopsis", "She reaches the salt flats at dusk.")]);
        assert!(out.starts_with("---\ntype: scene\n# what this is for\nstatus: drafting\naliases: [a, b]\nsynopsis: She reaches"));
        assert!(out.ends_with("---\n\n# Arrival\n\nText.\n"));
    }

    #[test]
    fn replaces_in_place_and_removes_with_an_empty_value() {
        let note = "---\nstatus: drafting\ntype: scene\n---\nBody\n";
        let out = set_keys(note, &[("status", "revised")]);
        assert_eq!(out, "---\nstatus: revised\ntype: scene\n---\nBody\n");
        let gone = set_keys(&out, &[("status", "  ")]);
        assert_eq!(gone, "---\ntype: scene\n---\nBody\n");
        // Removing the last key removes the block rather than leaving `---\n---`.
        assert_eq!(set_keys(&gone, &[("type", "")]), "Body\n");
    }

    #[test]
    fn creates_front_matter_only_when_there_is_something_to_put_in_it() {
        assert_eq!(set_keys("Body\n", &[("label", "")]), "Body\n");
        assert_eq!(
            set_keys("Body\n", &[("label", "Scene")]),
            "---\nlabel: Scene\n---\nBody\n"
        );
    }

    #[test]
    fn replaces_the_whole_of_a_value_that_runs_over_several_lines() {
        let text = "---\nsynopsis: >-\n  one\n\n  two\n# mine\nstatus: drafting\n---\nBody\n";
        assert_eq!(
            set_keys(text, &[("synopsis", "short")]),
            "---\nsynopsis: short\n# mine\nstatus: drafting\n---\nBody\n"
        );
        assert_eq!(
            set_keys(text, &[("synopsis", "")]),
            "---\n# mine\nstatus: drafting\n---\nBody\n"
        );
    }

    #[test]
    fn quotes_only_what_yaml_would_otherwise_misread() {
        assert_eq!(
            emit("synopsis", "A plain sentence"),
            "synopsis: A plain sentence"
        );
        assert_eq!(
            emit("synopsis", "Dusk: the flats"),
            "synopsis: \"Dusk: the flats\""
        );
        assert_eq!(emit("label", "no"), "label: \"no\"");
        // A quote inside a plain scalar is ordinary text to YAML, so it is left where it is;
        // only a value that *starts* with one would be read as a quoted scalar.
        assert_eq!(emit("synopsis", "say \"stop\""), "synopsis: say \"stop\"");
        assert_eq!(
            emit("synopsis", "\"Stop,\" she said"),
            "synopsis: \"\\\"Stop,\\\" she said\""
        );
        // What is quoted comes back unquoted.
        let note = set_keys("Body\n", &[("synopsis", "Dusk: the flats")]);
        assert_eq!(get_key(&note, "synopsis"), "Dusk: the flats");
    }

    #[test]
    fn a_nested_key_of_the_same_name_is_not_the_one_that_changes() {
        let note = "---\ncompile:\n  status: final\nstatus: drafting\n---\nBody\n";
        let out = set_keys(note, &[("status", "revised")]);
        assert_eq!(
            out,
            "---\ncompile:\n  status: final\nstatus: revised\n---\nBody\n"
        );
        assert_eq!(get_key(&out, "status"), "revised");
    }

    #[test]
    fn reads_quoted_values_of_either_kind() {
        let note = "---\na: \"one: two\"\nb: 'it''s'\nc: bare\n---\n";
        assert_eq!(get_key(note, "a"), "one: two");
        assert_eq!(get_key(note, "b"), "it's");
        assert_eq!(get_key(note, "c"), "bare");
        assert_eq!(get_key(note, "d"), "");
    }

    fn names(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    /// What the index makes of a note's `key`, which is what the Threads screen will show.
    fn indexed(text: &str, key: &str) -> Vec<String> {
        crate::index::extract::extract(text)
            .props
            .into_iter()
            .filter(|(k, _)| k == key)
            .map(|(_, v)| v)
            .collect()
    }

    #[test]
    fn writes_a_flow_list_and_touches_no_other_line() {
        let note = "---\ntype: scene\n# why\nstatus: drafting\n---\n\n# Arrival\n";
        let out = set_list(note, "threads", &names(&["Main plot", "Romance"]));
        assert_eq!(
            out,
            "---\ntype: scene\n# why\nstatus: drafting\nthreads: [Main plot, Romance]\n---\n\n# Arrival\n"
        );
        // In place the second time, and an empty list takes the key away again.
        let again = set_list(&out, "threads", &names(&["Romance"]));
        assert!(again.contains("\nthreads: [Romance]\n---\n"));
        assert_eq!(set_list(&again, "threads", &[]), note);
        // A note with no front matter gets one only when there is something to put in it.
        assert_eq!(set_list("Body\n", "threads", &[]), "Body\n");
        assert_eq!(
            set_list("Body\n", "threads", &names(&["  Mystery  ", ""])),
            "---\nthreads: [Mystery]\n---\nBody\n"
        );
    }

    #[test]
    fn a_list_comes_back_from_the_index_as_it_went_in() {
        // A comma, a quote, a bracket, a colon, an apostrophe: the names people give things.
        let awkward = names(&[
            "a",
            "b, c",
            "say \"when\"",
            "\"Stop\" she said",
            "[draft] plot",
            "Anna's secret",
            "Act 2: the fall",
            "no",
            "it's here, at last",
        ]);
        let note = set_list("Body\n", "threads", &awkward);
        assert_eq!(get_list(&note, "threads"), awkward);
        assert_eq!(indexed(&note, "threads"), awkward);
        assert!(note.ends_with("---\nBody\n"));

        // The one name the index cannot be given cleanly: it must be quoted and holds both
        // kinds of quote, so one of them is escaped. The file is still right.
        let both = names(&["\"Who's there?\""]);
        let note = set_list("Body\n", "threads", &both);
        assert_eq!(
            note,
            "---\nthreads: [\"\\\"Who's there?\\\"\"]\n---\nBody\n"
        );
        assert_eq!(get_list(&note, "threads"), both);

        // Without a comma among them the list stays on its one line.
        let plain = names(&["a", "[draft] plot", "Anna's secret", "Act 2: the fall"]);
        let note = set_list("Body\n", "threads", &plain);
        assert_eq!(
            note,
            "---\nthreads: [a, '[draft] plot', Anna's secret, 'Act 2: the fall']\n---\nBody\n"
        );
        assert_eq!(get_list(&note, "threads"), plain);
        assert_eq!(indexed(&note, "threads"), plain);
    }

    #[test]
    fn reads_a_list_however_it_was_written() {
        // The flow list someone typed by hand, with a comma inside its quotes.
        let flow = "---\nthreads: [a, \"b, c\", 'it''s']\n---\n";
        assert_eq!(get_list(flow, "threads"), ["a", "b, c", "it's"]);
        let block = "---\nthreads:\n  - Main plot\n  - \"Romance\"\ntype: scene\n---\n";
        assert_eq!(get_list(block, "threads"), ["Main plot", "Romance"]);
        let flush = "---\nthreads:\n- Main plot\n- Romance\ntype: scene\n---\n";
        assert_eq!(get_list(flush, "threads"), ["Main plot", "Romance"]);
        assert_eq!(
            get_list("---\nthreads: Mystery\n---\n", "threads"),
            ["Mystery"]
        );
        assert!(get_list("---\ntype: scene\n---\n", "threads").is_empty());
        assert!(get_list("No front matter\n", "threads").is_empty());

        // Rewriting a block list replaces all of it, indented or not, and nothing after it.
        assert_eq!(
            set_list(block, "threads", &names(&["Romance"])),
            "---\nthreads: [Romance]\ntype: scene\n---\n"
        );
        assert_eq!(set_list(flush, "threads", &[]), "---\ntype: scene\n---\n");
    }
}
