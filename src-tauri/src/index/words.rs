//! The word count (WP-5.13). One rule, written twice: `src/lib/wordcount.ts` counts the
//! document the editor holds, and this counts the markdown on disk, so the Binder, the
//! Corkboard, a View and the graph say what the status bar says. The two are held together by
//! one table of cases, `src/lib/wordcount.cases.json`, which both test suites read.
//!
//! **The rule.** A word is a run of letters and digits, with `'`, `’`, `-` or `.` allowed
//! between two of them; a Han, Hiragana, Katakana or Hangul character is a word by itself.
//! Front matter, code blocks and HTML comments are not prose. Markup is not words: list
//! numbers, task boxes, a callout's kind, a link's address, a highlight's colour, a footnote's
//! marker, a citation. A wiki link counts what it shows (its alias, else its target), a tag
//! counts one, an image and an embed none.
//!
//! The editor reads a parsed tree; this reads lines, like the rest of the index, and never
//! fails — on markdown it does not understand it counts what is written. Where the two can
//! still differ is listed in `docs/specs/WP-5.13-one-answer.md`.

use std::collections::HashSet;
use std::sync::OnceLock;

use regex::{Captures, Regex};

macro_rules! pattern {
    ($name:ident, $re:expr) => {
        fn $name() -> &'static Regex {
            static RE: OnceLock<Regex> = OnceLock::new();
            RE.get_or_init(|| Regex::new($re).expect("the word-count patterns are valid"))
        }
    };
}

// The two patterns of `wordcount.ts`, character for character.
pattern!(word, r"[\p{L}\p{N}]+(?:['’\-.][\p{L}\p{N}]+)*");
pattern!(cjk, r"[\p{Han}\p{Hiragana}\p{Katakana}\p{Hangul}]");
// The three of `lib/markdown/inline-syntax.ts`. `\x02` stands where a wiki link was, and a
// citation may not reach across one.
pattern!(
    wiki,
    r"(!?)\[\[([^\]|#]+?)(?:#([^\]|]+?))?(?:\|([^\]]+?))?\]\]"
);
pattern!(
    cite,
    r"\[[^\]\x02]*?-?@[\p{L}\p{N}_:.#$%&\-+?<>~/]+[^\]\x02]*?\]"
);
pattern!(tag, r"(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)");
pattern!(
    image,
    r"!\[(?:[^\[\]]|\[[^\[\]]*\])*\]\((?:[^()]|\([^()]*\))*\)"
);
// `](address "title")`: what is left of a link once its text is kept.
pattern!(
    link_tail,
    r#"\]\(\s*(?:<[^>]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)"#
);
pattern!(reference, r"\]\[([^\]]+)\]");
pattern!(
    definition,
    r#"^\[([^\]^][^\]]*)\]:\s*(?:<[^>]*>|\S+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$"#
);
pattern!(footnote_definition, r"^\[\^([^\]\s]+)\]:");
pattern!(footnote, r"\[\^([^\]\s]+)\]");
pattern!(comment, r"<!--.*?-->");
pattern!(
    entity,
    r"&(?:#([0-9]{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));"
);
// `&eacute;`, `&Uuml;`, `&szlig;`: a named reference for a letter of the Latin alphabet.
pattern!(
    letter_entity,
    r"^(?:[A-Za-z](?:acute|grave|circ|uml|tilde|cedil|ring|slash|caron)|szlig|aelig|AElig|oelig|OElig|eth|ETH|thorn|THORN)$"
);
// `lib/markdown/callout.ts`'s head, without the title.
pattern!(callout, r"^\[![A-Za-z][A-Za-z0-9_-]*(?:\|[^\]]*)?\][+-]?");

/// Stands where something that is not text was: a code span, an image, an escaped mark.
/// Not a letter, not white space, and no markdown reads it.
const GONE: char = '\u{1}';
/// Stands where a wiki link was.
const LINKED: char = '\u{2}';

/// The words in a run of plain text: `countWordsInText`.
pub fn in_text(text: &str) -> u32 {
    if text.is_ascii() {
        return word().find_iter(text).count() as u32;
    }
    let ideographs = cjk().find_iter(text).count();
    let rest = cjk().replace_all(text, " ");
    (word().find_iter(&rest).count() + ideographs) as u32
}

/// The words in a note, given its whole text (front matter and all).
pub fn count(text: &str) -> u32 {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let lines: Vec<&str> = text.lines().collect();
    let body = &lines[front_matter_end(&lines)..];
    let defs = Definitions::of(body);
    let mut walk = Walk::default();
    (0..body.len())
        .map(|i| walk.line(body[i], body.get(i + 1).copied(), &defs))
        .sum()
}

/// The index of the first line after the front matter: `---` on the first line and a closing
/// `---` somewhere below it. Without the closing line there is no front matter, only a rule.
fn front_matter_end(lines: &[&str]) -> usize {
    if lines.first().map(|l| l.trim_end()) != Some("---") {
        return 0;
    }
    lines
        .iter()
        .skip(1)
        .position(|l| l.trim_end() == "---")
        .map_or(0, |i| i + 2)
}

/// Link and footnote definitions, found before the walk: `[text][label]` is a link only when
/// `label` is defined somewhere, and `[^1]` a footnote marker only when its note exists.
#[derive(Default)]
struct Definitions {
    links: HashSet<String>,
    footnotes: HashSet<String>,
}

fn label(raw: &str) -> String {
    raw.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

impl Definitions {
    fn of(lines: &[&str]) -> Definitions {
        let mut defs = Definitions::default();
        if !lines.iter().any(|l| l.contains("]:")) {
            return defs;
        }
        let mut fence: Option<(char, usize)> = None;
        for line in lines {
            let t = line.trim_start();
            if let Some((mark, len)) = fence {
                if closes_fence(t, mark, len) {
                    fence = None;
                }
                continue;
            }
            if let Some(opened) = opens_fence(t) {
                fence = Some(opened);
                continue;
            }
            if line.len() - t.len() > 3 {
                continue;
            }
            if let Some(c) = footnote_definition().captures(t) {
                defs.footnotes.insert(label(&c[1]));
            } else if let Some(c) = definition().captures(t) {
                defs.links.insert(label(&c[1]));
            }
        }
        defs
    }
}

/// A run of three or more backticks or tildes that starts a code block.
fn opens_fence(t: &str) -> Option<(char, usize)> {
    let mark = t.chars().next().filter(|c| *c == '`' || *c == '~')?;
    let len = t.chars().take_while(|c| *c == mark).count();
    // "```js``` and on" is a code span, not a fence.
    if len < 3 || (mark == '`' && t[len..].contains('`')) {
        return None;
    }
    Some((mark, len))
}

fn closes_fence(t: &str, mark: char, len: usize) -> bool {
    let run = t.chars().take_while(|c| *c == mark).count();
    run >= len && t[run..].trim().is_empty()
}

/// White space at the start of a line, in columns (a tab is four), and what follows it.
fn indent(s: &str) -> (usize, &str) {
    let mut columns = 0;
    for (i, c) in s.char_indices() {
        match c {
            ' ' => columns += 1,
            '\t' => columns += 4,
            _ => return (columns, &s[i..]),
        }
    }
    (columns, "")
}

/// A line without its `>` marks, for finding the end of a code block inside a quote.
fn unquoted(line: &str) -> &str {
    let mut s = line.trim_start();
    while let Some(rest) = s.strip_prefix('>') {
        s = rest.trim_start();
    }
    s
}

/// What a line starts with before its text: quote marks, list markers, a task box.
struct Lead<'a> {
    rest: &'a str,
    /// Columns of white space before the first list marker or the text.
    indent: usize,
    /// How many `>` deep.
    quotes: usize,
    /// The line starts a list item.
    item: bool,
    /// The column that item's text starts at: what its own lines are indented to.
    content: usize,
}

fn after_bullet(t: &str) -> Option<&str> {
    let rest = t.strip_prefix(['-', '*', '+'])?;
    if rest.is_empty() {
        return Some(rest);
    }
    rest.strip_prefix([' ', '\t'])
}

/// `12.` or `12)` and a space: the number, how wide the marker is, and what follows.
fn after_number(t: &str) -> Option<(u32, usize, &str)> {
    let digits = t.bytes().take_while(u8::is_ascii_digit).count();
    if !(1..=9).contains(&digits) {
        return None;
    }
    let rest = t[digits..].strip_prefix(['.', ')'])?;
    let rest = if rest.is_empty() {
        rest
    } else {
        rest.strip_prefix([' ', '\t'])?
    };
    Some((t[..digits].parse().ok()?, digits + 2, rest))
}

/// `[ ] ` or `[x] ` at the start of a list item.
fn after_task_box(t: &str) -> &str {
    let s = t.trim_start();
    for open in ["[ ]", "[x]", "[X]"] {
        if let Some(rest) = s.strip_prefix(open) {
            if rest.starts_with([' ', '\t']) {
                return rest;
            }
        }
    }
    t
}

impl<'a> Lead<'a> {
    fn of(line: &'a str, walk: &Walk) -> Lead<'a> {
        let mut lead = Lead {
            rest: line,
            indent: 0,
            quotes: 0,
            item: false,
            content: 0,
        };
        let mut s = line;
        let mut column = 0;
        loop {
            let (columns, t) = indent(s);
            if !lead.item {
                lead.indent = columns;
                // Four columns in from where the text stands is code (or a wrapped line),
                // never a marker.
                if columns >= walk.content + 4 {
                    s = t;
                    break;
                }
            }
            column += columns;
            // In the middle of a paragraph only a list numbered 1 may begin: `1986. A good
            // year.` on a wrapped line is a sentence. A number back at the list's own margin
            // is the next item.
            let sentence = walk.paragraph && !lead.item && column >= walk.content;
            if let Some(rest) = t.strip_prefix('>') {
                lead.quotes += 1;
                column = 0;
                s = rest.strip_prefix(' ').unwrap_or(rest);
            } else if let Some(rest) = after_bullet(t) {
                lead.item = true;
                column += 2;
                s = after_task_box(rest);
            } else if let Some((_, width, rest)) = after_number(t)
                .filter(|(n, _, rest)| !sentence || (*n == 1 && !rest.trim().is_empty()))
            {
                lead.item = true;
                column += width;
                s = after_task_box(rest);
            } else {
                s = t;
                break;
            }
        }
        lead.rest = s;
        lead.content = column;
        lead
    }
}

/// The cells of a table row: split at each `|` that is not escaped, before anything else in
/// the row is read — so a `|` inside a code span or a wiki link ends a cell, as it does in the
/// editor, and `\|` is how to write one.
fn cells(row: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    let mut chars = row.trim().chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' && chars.peek() == Some(&'|') {
            chars.next();
            out.last_mut().expect("never empty").push('|');
        } else if c == '|' {
            out.push(String::new());
        } else {
            out.last_mut().expect("never empty").push(c);
        }
    }
    // The pipes at either edge of a row hold no cell.
    if out.first().is_some_and(|c| c.trim().is_empty()) {
        out.remove(0);
    }
    if out.last().is_some_and(|c| c.trim().is_empty()) {
        out.pop();
    }
    out
}

/// `| --- | :-: |`: the row under a table's header, with as many cells as the header has.
fn is_delimiter_row(line: &str, columns: usize) -> bool {
    let row = cells(unquoted(line));
    row.len() == columns
        && row.iter().all(|cell| {
            let dashes = cell.trim().trim_start_matches(':').trim_end_matches(':');
            !dashes.is_empty() && dashes.bytes().all(|b| b == b'-')
        })
}

/// The state a line-by-line reading needs to carry from one line to the next.
#[derive(Default)]
struct Walk {
    /// Inside a fenced code block: its mark and how many of them opened it.
    fence: Option<(char, usize)>,
    /// Inside an HTML comment that began a line and has not ended.
    comment: bool,
    /// The last line was paragraph text.
    paragraph: bool,
    /// Inside a list (or a footnote): indented lines are its text, not code.
    list: bool,
    /// The column the innermost list item's text starts at; 0 outside a list.
    content: usize,
    /// Inside a table: each row is read a cell at a time.
    table: bool,
    blank_before: bool,
    /// How many `>` deep the last line was.
    quotes: usize,
    carried: Carried,
}

/// What the text of a paragraph carries from one of its lines to the next.
#[derive(Default)]
struct Carried {
    /// A `==` highlight is open.
    highlight: bool,
    /// An HTML comment opened inside a sentence and has not closed.
    comment: bool,
}

impl Walk {
    fn line(&mut self, raw: &str, next: Option<&str>, defs: &Definitions) -> u32 {
        if let Some((mark, len)) = self.fence {
            if closes_fence(unquoted(raw), mark, len) {
                self.fence = None;
            }
            return 0;
        }
        if self.comment {
            // An HTML comment that starts a line is a block: it takes the rest of the line
            // it ends on with it.
            self.comment = !raw.contains("-->");
            return 0;
        }

        if self.carried.comment && !raw.trim().is_empty() {
            let Some(end) = raw.find("-->") else {
                return 0;
            };
            self.carried.comment = false;
            return inline(&raw[end + 3..], defs, &mut self.carried);
        }

        let lead = Lead::of(raw, self);
        let mid_paragraph = self.paragraph;
        let deeper = lead.quotes > self.quotes;
        if lead.quotes != self.quotes {
            self.table = false;
        }
        self.quotes = lead.quotes;
        // A list ends at a line back at the margin after a blank one.
        if self.blank_before && !lead.item && lead.indent < 2 {
            self.leave_list();
        }
        if lead.item {
            self.list = true;
            self.content = lead.content;
            self.carried = Carried::default();
            self.table = false;
        }

        let mut rest = lead.rest;
        if rest.trim().is_empty() {
            self.blank_before = !lead.item;
            self.paragraph = false;
            self.carried = Carried::default();
            self.table = false;
            if raw.trim().is_empty() {
                self.quotes = 0;
            }
            return 0;
        }
        self.blank_before = false;

        if lead.indent >= self.content + 4 && !lead.item && !mid_paragraph {
            return 0; // an indented code block
        }
        if let Some(opened) = opens_fence(rest) {
            self.fence = Some(opened);
            self.paragraph = false;
            self.table = false;
            return 0;
        }
        if let Some(inside) = rest.strip_prefix("<!--") {
            self.comment = !inside.contains("-->");
            self.paragraph = false;
            self.table = false;
            return 0;
        }
        if lead.quotes == 0 && !lead.item && !mid_paragraph {
            if let Some(found) = footnote_definition().find(rest) {
                rest = &rest[found.end()..];
                self.list = true;
                self.content = 4;
            } else if definition().is_match(rest) {
                return 0;
            }
        }
        // `> [!note] Title`: only the first line of a quote can be a callout's head.
        if deeper {
            if let Some(head) = callout().find(rest) {
                rest = &rest[head.end()..];
            }
        }
        let hashes = rest.bytes().take_while(|b| *b == b'#').count();
        let heading = (1..=6).contains(&hashes)
            && (rest.len() == hashes || rest[hashes..].starts_with([' ', '\t']));
        if heading {
            self.carried = Carried::default();
            self.table = false;
            // A heading at the margin is not part of the list above it.
            if !lead.item && lead.indent < 2 {
                self.leave_list();
            }
        }
        if !self.table && !heading && rest.contains('|') {
            let columns = cells(rest).len();
            self.table = next.is_some_and(|line| is_delimiter_row(line, columns));
        }
        let words = if self.table {
            cells(rest)
                .iter()
                .map(|cell| inline(cell, defs, &mut Carried::default()))
                .sum()
        } else {
            inline(rest, defs, &mut self.carried)
        };
        self.paragraph = !heading;
        if heading || self.table {
            self.carried = Carried::default();
        }
        words
    }

    fn leave_list(&mut self) {
        self.list = false;
        self.content = 0;
    }
}

/// The words in one line of text, markup taken out of it first.
fn inline(line: &str, defs: &Definitions, carried: &mut Carried) -> u32 {
    if !carried.highlight && !line.contains(['`', '\\', '<', '&', '[', '#', '=']) {
        return in_text(line);
    }
    let mut words = 0;
    let mut s = code_spans(line, &mut words);
    if s.contains('\\') {
        s = escapes(&s);
    }
    if s.contains("<!--") {
        s = comment().replace_all(&s, "\u{1}").into_owned();
        // One that does not close here runs on over the lines below.
        if let Some(open) = s.find("<!--") {
            s.truncate(open);
            carried.comment = true;
        }
    }
    if s.contains('[') {
        if s.contains("![") {
            s = image().replace_all(&s, "\u{1}").into_owned();
        }
        if s.contains("](") {
            s = link_tail().replace_all(&s, "]").into_owned();
        }
        if !defs.links.is_empty() && s.contains("][") {
            s = reference()
                .replace_all(&s, |c: &Captures| {
                    if defs.links.contains(&label(&c[1])) {
                        "]".to_string()
                    } else {
                        c[0].to_string()
                    }
                })
                .into_owned();
        }
        if !defs.footnotes.is_empty() && s.contains("[^") {
            s = footnote()
                .replace_all(&s, |c: &Captures| {
                    if defs.footnotes.contains(&label(&c[1])) {
                        GONE.to_string()
                    } else {
                        c[0].to_string()
                    }
                })
                .into_owned();
        }
    }
    if s.contains('&') {
        s = entities(&s);
    }
    if s.contains("[[") {
        s = wiki()
            .replace_all(&s, |c: &Captures| {
                if c[1].is_empty() {
                    // What the link shows: its alias if it has one, else its target.
                    let shown = c.get(4).or(c.get(2)).map_or("", |m| m.as_str());
                    words += in_text(shown.trim());
                }
                LINKED.to_string()
            })
            .into_owned();
    }
    if s.contains('@') && s.contains('[') {
        s = cite().replace_all(&s, "\u{1}").into_owned();
    }
    if s.contains('#') {
        s = tag()
            .replace_all(&s, |c: &Captures| {
                // `#2026` is a number, not a tag.
                if c[2].bytes().all(|b| b.is_ascii_digit()) {
                    return c[0].to_string();
                }
                words += 1;
                format!("{}{GONE}", &c[1])
            })
            .into_owned();
    }
    if carried.highlight || s.contains("==") {
        s = highlights(&s, &mut carried.highlight);
    }
    words + in_text(&s)
}

/// Counts what is inside each `` `code span` `` as plain text and takes the span out, so
/// nothing in it is read as markup.
fn code_spans(line: &str, words: &mut u32) -> String {
    if !line.contains('`') {
        return line.to_string();
    }
    let c: Vec<char> = line.chars().collect();
    let run = |at: usize| c[at..].iter().take_while(|x| **x == '`').count();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < c.len() {
        if c[i] == '\\' && c.get(i + 1) == Some(&'`') {
            out.push_str("\\`");
            i += 2;
            continue;
        }
        if c[i] != '`' {
            out.push(c[i]);
            i += 1;
            continue;
        }
        let open = run(i);
        let mut j = i + open;
        let mut close = None;
        while j < c.len() {
            if c[j] == '`' {
                let len = run(j);
                if len == open {
                    close = Some(j);
                    break;
                }
                j += len;
            } else {
                j += 1;
            }
        }
        match close {
            Some(j) => {
                let inside: String = c[i + open..j].iter().collect();
                *words += in_text(&inside);
                out.push(GONE);
                i = j + open;
            }
            None => {
                out.extend(std::iter::repeat_n('`', open));
                i += open;
            }
        }
    }
    out
}

/// `\*` is a star and `\-` a hyphen. An escaped mark is left as itself only where it can join
/// a word (`it\'s`); anywhere else it is taken out, so it cannot be read as markup.
fn escapes(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        match chars.peek() {
            Some(next) if c == '\\' && next.is_ascii_punctuation() => {
                out.push(if matches!(next, '\'' | '-' | '.') {
                    *next
                } else {
                    GONE
                });
                chars.next();
            }
            _ => out.push(c),
        }
    }
    out
}

/// Numeric character references, and the named ones a writer is likely to meet. Any other
/// name is left as written, which is what the editor shows for a name that means nothing.
fn entities(s: &str) -> String {
    entity()
        .replace_all(s, |c: &Captures| {
            let decoded = if let Some(n) = c.get(1) {
                n.as_str().parse().ok().and_then(char::from_u32)
            } else if let Some(n) = c.get(2) {
                u32::from_str_radix(n.as_str(), 16)
                    .ok()
                    .and_then(char::from_u32)
            } else {
                named(&c[3])
            };
            decoded.map_or_else(|| c[0].to_string(), String::from)
        })
        .into_owned()
}

fn named(name: &str) -> Option<char> {
    Some(match name {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        "nbsp" => '\u{a0}',
        "ensp" => '\u{2002}',
        "emsp" => '\u{2003}',
        "thinsp" => '\u{2009}',
        "ndash" => '–',
        "mdash" => '—',
        "hellip" => '…',
        "lsquo" => '‘',
        "rsquo" => '’',
        "ldquo" => '“',
        "rdquo" => '”',
        "laquo" => '«',
        "raquo" => '»',
        "middot" => '·',
        "bull" => '•',
        "copy" => '©',
        "reg" => '®',
        "trade" => '™',
        "times" => '×',
        "deg" => '°',
        "sect" => '§',
        "para" => '¶',
        "pound" => '£',
        "euro" => '€',
        "cent" => '¢',
        "yen" => '¥',
        // Which letter does not matter to a count; that it is one does.
        _ if letter_entity().is_match(name) => 'e',
        _ => return None,
    })
}

/// Takes the `{blue}` off a closed highlight, by `lib/markdown/highlight.ts`'s rules: `==`
/// opens before something that is not a space and closes after something that is not one.
/// `open` carries a highlight across the lines of a paragraph.
fn highlights(s: &str, open: &mut bool) -> String {
    const COLOURS: [&str; 4] = ["{yellow}", "{blue}", "{green}", "{orange}"];
    let c: Vec<char> = s.chars().collect();
    let solid = |x: Option<&char>| x.is_some_and(|x| !x.is_whitespace() && *x != '=');
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < c.len() {
        if c[i] != '=' || c.get(i + 1) != Some(&'=') {
            out.push(c[i]);
            i += 1;
            continue;
        }
        let before = i.checked_sub(1).and_then(|p| c.get(p));
        let after = c.get(i + 2);
        if !*open && before != Some(&'=') && solid(after) {
            *open = true;
            out.push_str("==");
            i += 2;
        } else if *open && solid(before) && after != Some(&'=') {
            *open = false;
            out.push_str("==");
            i += 2;
            let tail: String = c[i..].iter().take(8).collect();
            if let Some(colour) = COLOURS.iter().find(|colour| tail.starts_with(**colour)) {
                out.push(GONE);
                i += colour.len();
            }
        } else {
            out.push(c[i]);
            i += 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Case {
        name: String,
        markdown: String,
        words: u32,
    }

    /// The same file `src/lib/wordcount.test.ts` reads: a case added there is a case the
    /// index must count the way the editor does.
    const CASES: &str = include_str!("../../../src/lib/wordcount.cases.json");

    #[test]
    fn counts_every_shared_case_as_the_editor_does() {
        let cases: Vec<Case> = serde_json::from_str(CASES).expect("the cases are valid JSON");
        assert!(cases.len() > 30, "the shared cases were not read");
        let wrong: Vec<String> = cases
            .iter()
            .filter(|c| count(&c.markdown) != c.words)
            .map(|c| {
                format!(
                    "{}: {} here, {} expected",
                    c.name,
                    count(&c.markdown),
                    c.words
                )
            })
            .collect();
        assert!(wrong.is_empty(), "\n{}", wrong.join("\n"));
    }

    #[test]
    fn plain_text_is_counted_by_the_editors_two_patterns() {
        assert_eq!(in_text("The well-known author's 3 books"), 5);
        assert_eq!(in_text("colour, organise; centre."), 3);
        assert_eq!(in_text("日本語の段落"), 6);
        assert_eq!(in_text(""), 0);
    }

    #[test]
    fn front_matter_needs_its_closing_line() {
        assert_eq!(count("---\ntitle: x\n---\none two\n"), 2);
        // No closing line: a rule and a paragraph, as the editor shows it.
        assert_eq!(count("---\none two\n"), 2);
    }

    #[test]
    fn a_reference_is_only_markup_when_it_is_defined() {
        assert_eq!(count("See [the docs][ref] here.\n"), 5);
        assert_eq!(count("A claim.[^1]\n"), 3);
    }

    #[test]
    fn a_comment_inside_a_sentence_can_run_over_lines() {
        assert_eq!(count("para <!-- open\nacross lines --> end\n"), 2);
        assert_eq!(count("<!-- open\nacross lines --> not shown\n\nshown\n"), 1);
    }

    #[test]
    fn a_highlight_can_close_on_a_later_line_of_its_paragraph() {
        assert_eq!(count("==marked over\ntwo lines=={green} end\n"), 5);
        assert_eq!(count("==never closed\n\nplain=={green}\n"), 4);
    }
}
