//! View commands (WP-7.6).

use tauri::State;

use crate::folio::{Folio, FolioError, Result};
use crate::front_matter;
use crate::index::views::{ViewRows, BUILT_IN};
use crate::state::AppState;
use crate::views::{is_scalar, View};

fn with_folio<T>(state: &State<AppState>, f: impl FnOnce(&Folio) -> Result<T>) -> Result<T> {
    let guard = state
        .folio
        .lock()
        .map_err(|e| FolioError::Io(e.to_string()))?;
    f(guard.as_ref().ok_or(FolioError::NoFolioOpen)?)
}

/// Every View in the Folio, by name.
#[tauri::command]
#[specta::specta]
pub fn views_list(state: State<AppState>) -> Result<Vec<View>> {
    with_folio(&state, |folio| folio.views())
}

/// Creates a View (empty `id`) or replaces the one with that id. Returns them all, the way
/// the Bounding commands do, so the caller has one list to show.
#[tauri::command]
#[specta::specta]
pub fn view_write(state: State<AppState>, view: View) -> Result<Vec<View>> {
    with_folio(&state, |folio| {
        folio.write_view(view)?;
        folio.views()
    })
}

#[tauri::command]
#[specta::specta]
pub fn view_delete(state: State<AppState>, id: String) -> Result<Vec<View>> {
    with_folio(&state, |folio| {
        folio.delete_view(&id)?;
        folio.views()
    })
}

/// The rows a View shows: the notes `query` matches, under `columns`, sorted by `sort`.
#[tauri::command]
#[specta::specta]
pub fn view_rows(
    state: State<AppState>,
    query: String,
    columns: Vec<String>,
    sort: String,
) -> Result<ViewRows> {
    let guard = state
        .index
        .lock()
        .map_err(|e| FolioError::Io(e.to_string()))?;
    let index = guard.as_ref().ok_or(FolioError::NoFolioOpen)?;
    index.view_rows(&query, &columns, &sort)
}

/// Sets one front-matter key on one note from a table cell — the same atomic,
/// Snapshot-taking write a Corkboard card uses (ADR-004: what a note says about itself
/// lives in the note). An empty value removes the key.
#[tauri::command]
#[specta::specta]
pub fn view_cell_write(
    state: State<AppState>,
    path: String,
    key: String,
    value: String,
) -> Result<()> {
    let key = key.trim().to_string();
    let plain = !key.is_empty()
        && key
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-');
    if !plain || key == "title" || BUILT_IN.contains(&key.to_lowercase().as_str()) {
        return Err(FolioError::InvalidPath(format!(
            "{key} is not a property a cell can set"
        )));
    }
    with_folio(&state, |folio| {
        let note = folio.read_note(&path)?;
        if !is_scalar(&note.text, &key) {
            return Err(FolioError::InvalidPath(format!(
                "{key} holds several values in this note; edit it in the note"
            )));
        }
        // A cell is one line: a pasted newline would otherwise end the value early.
        let value = value.replace(['\r', '\n'], " ");
        let text = front_matter::set_keys(&note.text, &[(key.as_str(), value.as_str())]);
        if text != note.text {
            folio.write_note(&path, &text, None)?;
        }
        Ok(())
    })
}
