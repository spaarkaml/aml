//! The story bible (WP-5.9): the people, places, factions and things of a story, kept as
//! ordinary notes beside the manuscript — and where each of them turns up in it.
//!
//! Appearances are *read*, not recorded. A bible note appears in a document when the
//! document's text — or its card's synopsis, for a chapter still only planned — names it: its title, its file name or one of its `aliases`, as a whole
//! word, in the case it is written in. Nobody links a character's name every time it occurs
//! in prose, and a `characters:` list on every scene is bookkeeping that is wrong the first
//! time the scene is rewritten; the manuscript already says who is in it. A `[[link]]` to the
//! note carries its name too, so links count without a second rule.
//!
//! Which is also what the count is and is not: a guide to where to look, not a concordance.
//! A name that is also a word — Will, Rose, May — matches when it is capitalised, and that
//! catches most prose and not all of it.

use std::collections::HashMap;

use regex::Regex;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::folio::{Folio, Result};
use crate::index::bible::BibleNote;
use crate::templates::{front_matter_keys, TEMPLATES_DIR};
use crate::views::View;

/// The Types a story bible starts with, and the Template each is made from. They are written
/// into `_templates/` once, when a Project is first given a bible, and only if no Template of
/// that name is there: after that they are the user's files, and so are the fields.
pub const TEMPLATES: [(&str, &str); 4] = [
    (
        "character",
        "---\ntype: character\naliases: []\nrole:\nwants:\nobstacle:\narc:\n---\n\n# {{title}}\n\n## Appearance\n\n## Voice\n\n## History\n",
    ),
    (
        "place",
        "---\ntype: place\naliases: []\nkind:\nregion:\n---\n\n# {{title}}\n\n## What it is like\n\n## What happens here\n",
    ),
    (
        "faction",
        "---\ntype: faction\naliases: []\nkind:\nleader:\n---\n\n# {{title}}\n\n## What they want\n\n## Who belongs\n",
    ),
    (
        "item",
        "---\ntype: item\naliases: []\nowner:\nsignificance:\n---\n\n# {{title}}\n\n## What it is\n\n## Where it has been\n",
    ),
];

/// What each starting Type is called in the plural, for the View made of it, with the icon it
/// is given in `types.yaml` when it has none.
pub const STARTING: [(&str, &str, &str); 4] = [
    ("character", "Cast", "👤"),
    ("place", "Places", "📍"),
    ("faction", "Factions", "🚩"),
    ("item", "Items", "🔑"),
];

/// A name shorter than this is not matched: an initial is in every sentence.
const MIN_NAME: usize = 2;

/// Everything a note can be called, longest first and without repeats.
pub fn names_of(title: &str, stem: &str, aliases: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for name in [title, stem]
        .into_iter()
        .chain(aliases.iter().map(String::as_str))
    {
        let name = name.trim();
        if name.chars().count() >= MIN_NAME && !out.iter().any(|n| n == name) {
            out.push(name.to_string());
        }
    }
    out.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
    out
}

/// The part of a note that is prose: a document's own front matter does not count as it
/// naming anybody.
pub fn body_of(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("---\n") else {
        return text;
    };
    match rest.find("\n---") {
        Some(end) => {
            let after = &rest[end + 4..];
            after.strip_prefix('\n').unwrap_or(after)
        }
        None => text,
    }
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// One compiled pass over a document for every name in the bible at once.
pub struct Matcher {
    regex: Option<Regex>,
    /// A name → the bible notes that answer to it. Two notes may share one, and both count:
    /// that is the user's to resolve, not something to guess at.
    owners: HashMap<String, Vec<usize>>,
}

impl Matcher {
    /// `names[i]` is everything note `i` can be called.
    pub fn new(names: &[Vec<String>]) -> Self {
        let mut owners: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, list) in names.iter().enumerate() {
            for name in list {
                let who = owners.entry(name.clone()).or_default();
                if !who.contains(&i) {
                    who.push(i);
                }
            }
        }
        // Longest first, because the alternation takes the first branch that matches: "Anna
        // Kovacs" has to be tried before "Anna" or the surname is never seen.
        let mut all: Vec<&String> = owners.keys().collect();
        all.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
        let pattern = all
            .iter()
            .map(|n| regex::escape(n))
            .collect::<Vec<_>>()
            .join("|");
        let regex = if pattern.is_empty() {
            None
        } else {
            Regex::new(&pattern).ok()
        };
        Self { regex, owners }
    }

    /// How often each note is named in `text`, by index. Notes that are not named are absent.
    pub fn count(&self, text: &str) -> HashMap<usize, u32> {
        let mut out: HashMap<usize, u32> = HashMap::new();
        let Some(regex) = &self.regex else {
            return out;
        };
        for m in regex.find_iter(text) {
            // A whole word: "Anna" is not in "Annabel", and is in "Anna's". Checked by hand
            // rather than with `\b`, which has no opinion about a name that ends in a bracket.
            let before = text[..m.start()].chars().next_back();
            let after = text[m.end()..].chars().next();
            let first = m.as_str().chars().next();
            let last = m.as_str().chars().next_back();
            let open = !(first.is_some_and(is_word) && before.is_some_and(is_word));
            let shut = !(last.is_some_and(is_word) && after.is_some_and(is_word));
            if !(open && shut) {
                continue;
            }
            for &i in self.owners.get(m.as_str()).into_iter().flatten() {
                *out.entry(i).or_default() += 1;
            }
        }
        out
    }
}

/// How often one document names one bible note.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceCount {
    /// Folio-relative path of the document.
    pub path: String,
    pub count: u32,
}

/// A bible note and every document that names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceRow {
    pub path: String,
    pub title: String,
    pub r#type: String,
    /// In the order the documents were given — Binder order — and only those that name it.
    pub documents: Vec<AppearanceCount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Appearances {
    pub rows: Vec<AppearanceRow>,
}

fn stem_of(path: &str) -> &str {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.strip_suffix(".md").unwrap_or(name)
}

impl Folio {
    /// Which of `documents` name which of the bible's notes. Each document is read once and
    /// matched against every name in one pass; a document that cannot be read names nobody.
    pub fn appearances(&self, bible: &[BibleNote], documents: &[String]) -> Appearances {
        let names: Vec<Vec<String>> = bible
            .iter()
            .map(|n| names_of(&n.title, stem_of(&n.path), &n.aliases))
            .collect();
        let matcher = Matcher::new(&names);
        let mut rows: Vec<AppearanceRow> = bible
            .iter()
            .map(|n| AppearanceRow {
                path: n.path.clone(),
                title: n.title.clone(),
                r#type: n.r#type.clone(),
                documents: Vec::new(),
            })
            .collect();
        for path in documents {
            let Ok(note) = self.read_note(path) else {
                continue;
            };
            // The synopsis counts as well as the text. A chapter that is still only a card
            // already says who is in it, and planning is when you most need to see that; the
            // rest of the front matter stays out, so `pov: Tom` is still not Tom on the page.
            let synopsis = crate::front_matter::get_key(&note.text, crate::project::SYNOPSIS_KEY);
            let text = format!("{synopsis}\n{}", body_of(&note.text));
            let mut found: Vec<(usize, u32)> = matcher.count(&text).into_iter().collect();
            found.sort();
            for (i, count) in found {
                rows[i].documents.push(AppearanceCount {
                    path: path.clone(),
                    count,
                });
            }
        }
        Appearances { rows }
    }

    /// The parts of giving a Project a story bible that are not the manifest: the Templates,
    /// an icon for each starting Type, and a View of each. Every step leaves alone what is
    /// already there, so asking twice changes nothing the second time and a Template the
    /// user has rewritten is never put back.
    pub fn seed_bible(&self, bible_rel: &str, counts: &HashMap<String, u32>) -> Result<()> {
        for (id, text) in TEMPLATES {
            let path = format!("{TEMPLATES_DIR}/{id}.md");
            if !self.resolve(&path)?.exists() {
                self.write_note(&path, text, None)?;
            }
        }

        let types = self.note_types(counts)?;
        for (id, _, icon) in STARTING {
            if let Some(ty) = types.iter().find(|t| t.id == id) {
                if ty.icon.is_empty() {
                    let mut with_icon = ty.clone();
                    with_icon.icon = icon.to_string();
                    self.write_note_type(&with_icon)?;
                }
            }
        }

        let existing = self.views()?;
        for (id, name, _) in STARTING {
            let query = format!("type:{id} path:\"{bible_rel}\"");
            if existing.iter().any(|v| v.query == query) {
                continue;
            }
            // The Type's own fields, read from the Template that is actually in the Folio —
            // which may be the user's rewritten one, and is then the truth about the Type.
            let columns = self
                .template_text(id)
                .map(|t| {
                    front_matter_keys(&t)
                        .into_iter()
                        .filter(|k| k != "type")
                        .collect()
                })
                .unwrap_or_default();
            // A second Project's Cast says whose it is; the first is just the Cast.
            let name = if existing.iter().any(|v| v.name == name) {
                let project = bible_rel
                    .rsplit_once('/')
                    .map(|(p, _)| stem_of(p))
                    .unwrap_or(bible_rel);
                format!("{name} — {project}")
            } else {
                name.to_string()
            };
            self.write_view(View {
                id: String::new(),
                name,
                query,
                sort: String::new(),
                columns,
            })?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(list: &[&str]) -> Vec<String> {
        list.iter().map(|x| x.to_string()).collect()
    }

    fn matcher() -> Matcher {
        Matcher::new(&[
            names_of(
                "Anna Kovacs",
                "Anna Kovacs",
                &s(&["Anna", "Annie", "Ms Kovacs"]),
            ),
            names_of("Will", "Will", &[]),
            names_of("St. Mary's (old)", "St Marys", &s(&["the old church"])),
        ])
    }

    #[test]
    fn names_are_unique_and_longest_first() {
        let n = names_of("Anna Kovacs", "Anna Kovacs", &s(&["Anna", "A", " Annie "]));
        assert_eq!(n, vec!["Anna Kovacs", "Annie", "Anna"]);
    }

    #[test]
    fn a_title_an_alias_and_a_link_all_count() {
        let text = "Anna Kovacs came in. \"Annie,\" he said, and Ms Kovacs turned. See [[Anna Kovacs|her]].";
        assert_eq!(matcher().count(text).get(&0), Some(&4));
    }

    #[test]
    fn the_full_name_is_one_mention_not_two() {
        assert_eq!(matcher().count("Anna Kovacs").get(&0), Some(&1));
    }

    #[test]
    fn a_name_inside_a_longer_word_is_not_a_mention() {
        let c = matcher().count("Annabel and Willow went. Anna's coat; Will's hat.");
        assert_eq!(c.get(&0), Some(&1), "Anna's, not Annabel");
        assert_eq!(c.get(&1), Some(&1), "Will's, not Willow");
    }

    #[test]
    fn a_word_that_merely_matches_a_name_does_not_count_in_lower_case() {
        let c = matcher().count("She will go, if Will will let her.");
        assert_eq!(c.get(&1), Some(&1));
    }

    #[test]
    fn punctuation_in_a_name_is_matched_literally() {
        let c = matcher().count("They met at St. Mary's (old), by the old church wall.");
        assert_eq!(c.get(&2), Some(&2));
        assert!(matcher().count("St Xavier's (old)").is_empty());
    }

    #[test]
    fn two_notes_sharing_a_name_both_count() {
        let m = Matcher::new(&[
            names_of("Tom Reed", "Tom Reed", &s(&["Tom"])),
            names_of("Tom Hale", "Tom Hale", &s(&["Tom"])),
        ]);
        let c = m.count("Tom laughed.");
        assert_eq!((c.get(&0), c.get(&1)), (Some(&1), Some(&1)));
    }

    #[test]
    fn nobody_named_is_an_empty_answer_and_so_is_an_empty_bible() {
        assert!(matcher()
            .count("The flats went on past the light.")
            .is_empty());
        assert!(Matcher::new(&[]).count("Anna").is_empty());
    }

    #[test]
    fn front_matter_is_not_prose() {
        assert_eq!(body_of("---\npov: Anna\n---\n\nBody.\n"), "\nBody.\n");
        assert_eq!(
            body_of("No front matter. Anna.\n"),
            "No front matter. Anna.\n"
        );
        assert_eq!(body_of("---\nunterminated\n"), "---\nunterminated\n");
    }

    #[test]
    fn every_starting_type_has_a_template_that_declares_it() {
        for (id, _, _) in STARTING {
            let (_, text) = TEMPLATES.iter().find(|(t, _)| *t == id).unwrap();
            assert!(text.contains(&format!("type: {id}\n")));
            assert!(text.contains("aliases: []"));
        }
    }

    fn book() -> (tempfile::TempDir, Folio) {
        let dir = tempfile::tempdir().unwrap();
        let folio = Folio::create(dir.path(), Some("T")).unwrap();
        (dir, folio)
    }

    #[test]
    fn appearances_follow_the_documents_given_and_skip_front_matter() {
        let (_dir, folio) = book();
        folio
            .write_note(
                "Book/01.md",
                "---\npov: Tom\n---\n\nAnna walked. Annie ran.\n",
                None,
            )
            .unwrap();
        folio
            .write_note(
                "Book/02.md",
                "---\nsynopsis: Tom waits at the ford.\n---\n\nNobody here.\n",
                None,
            )
            .unwrap();
        folio
            .write_note("Book/03.md", "Tom and Anna.\n", None)
            .unwrap();
        let bible = vec![
            BibleNote {
                path: "Book/bible/character/Anna.md".into(),
                title: "Anna".into(),
                r#type: "character".into(),
                aliases: vec!["Annie".into()],
            },
            BibleNote {
                path: "Book/bible/character/Tom.md".into(),
                title: "Tom".into(),
                r#type: "character".into(),
                aliases: vec![],
            },
        ];
        let docs = s(&["Book/01.md", "Book/02.md", "Book/03.md", "Book/gone.md"]);
        let a = folio.appearances(&bible, &docs);
        let seen = |i: usize| -> Vec<(String, u32)> {
            a.rows[i]
                .documents
                .iter()
                .map(|d| (d.path.clone(), d.count))
                .collect()
        };
        assert_eq!(
            seen(0),
            vec![("Book/01.md".to_string(), 2), ("Book/03.md".to_string(), 1)]
        );
        assert_eq!(
            seen(1),
            vec![("Book/02.md".to_string(), 1), ("Book/03.md".to_string(), 1)],
            "a synopsis that names Tom counts; pov: Tom in front matter does not"
        );
    }

    #[test]
    fn seeding_twice_changes_nothing_and_never_overwrites_a_template() {
        let (dir, folio) = book();
        folio
            .write_note(
                "_templates/place.md",
                "---\ntype: place\nmine: yes\n---\n",
                None,
            )
            .unwrap();
        let counts = HashMap::new();
        folio.seed_bible("Book/bible", &counts).unwrap();

        let place = std::fs::read_to_string(dir.path().join("_templates/place.md")).unwrap();
        assert!(place.contains("mine: yes"), "the user's Template is theirs");
        assert!(dir.path().join("_templates/character.md").exists());

        let views = folio.views().unwrap();
        assert_eq!(views.len(), 4);
        let cast = views.iter().find(|v| v.name == "Cast").unwrap();
        assert_eq!(cast.query, "type:character path:\"Book/bible\"");
        assert_eq!(
            cast.columns,
            vec!["aliases", "role", "wants", "obstacle", "arc"]
        );
        let places = views.iter().find(|v| v.name == "Places").unwrap();
        assert_eq!(
            places.columns,
            vec!["mine"],
            "columns come from the Template that is there"
        );

        let types = folio.note_types(&counts).unwrap();
        assert_eq!(
            types.iter().find(|t| t.id == "character").unwrap().icon,
            "👤"
        );

        folio.seed_bible("Book/bible", &counts).unwrap();
        assert_eq!(folio.views().unwrap().len(), 4, "asking again adds nothing");

        // A second Project gets Views of its own, named for it.
        folio.seed_bible("Other Book/bible", &counts).unwrap();
        let views = folio.views().unwrap();
        assert_eq!(views.len(), 8);
        assert!(views.iter().any(|v| v.name == "Cast — Other Book"));
    }
}
