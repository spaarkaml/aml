//! Whiteboard commands (WP-7.7). The path checks and the mtime guard are in
//! `crate::whiteboards`; nothing here reaches the disk any other way.

use tauri::State;

use crate::folio::{Folio, FolioError, Result};
use crate::state::AppState;
use crate::whiteboards::{WhiteboardFile, WhiteboardInfo};

fn with_folio<T>(state: &State<AppState>, f: impl FnOnce(&Folio) -> Result<T>) -> Result<T> {
    let guard = state
        .folio
        .lock()
        .map_err(|e| FolioError::Io(e.to_string()))?;
    f(guard.as_ref().ok_or(FolioError::NoFolioOpen)?)
}

/// The Whiteboards of the Project at `project`, by name.
#[tauri::command]
#[specta::specta]
pub fn whiteboards_list(state: State<AppState>, project: String) -> Result<Vec<WhiteboardInfo>> {
    with_folio(&state, |f| f.whiteboards(&project))
}

/// A free name for a new Whiteboard in `project` and the path it will have. Nothing is
/// written: the file, and the `whiteboards/` folder, are made by the first `whiteboard_write`.
#[tauri::command]
#[specta::specta]
pub fn whiteboard_new(
    state: State<AppState>,
    project: String,
    name: String,
) -> Result<WhiteboardInfo> {
    with_folio(&state, |f| f.name_whiteboard(&project, &name))
}

/// One Whiteboard's SVG and the mtime a write must name.
#[tauri::command]
#[specta::specta]
pub fn whiteboard_read(state: State<AppState>, path: String) -> Result<WhiteboardFile> {
    with_folio(&state, |f| f.read_whiteboard(&path))
}

/// Writes a Whiteboard atomically, and only if the file on disk is the one the caller holds:
/// `expected_mtime` is the mtime last read, or null for a Whiteboard with no file yet.
/// Refused with `conflict` otherwise, and nothing is written.
#[tauri::command]
#[specta::specta]
pub fn whiteboard_write(
    state: State<AppState>,
    path: String,
    text: String,
    // f64 because specta forbids u64 in command arguments; ms timestamps fit in 2^53.
    expected_mtime: Option<f64>,
) -> Result<WhiteboardInfo> {
    with_folio(&state, |f| {
        f.write_whiteboard(&path, &text, expected_mtime.map(|m| m as u64))
    })
}

#[tauri::command]
#[specta::specta]
pub fn whiteboard_rename(
    state: State<AppState>,
    path: String,
    name: String,
) -> Result<WhiteboardInfo> {
    with_folio(&state, |f| f.rename_whiteboard(&path, &name))
}

/// Moves a Whiteboard to the OS Trash.
#[tauri::command]
#[specta::specta]
pub fn whiteboard_trash(state: State<AppState>, path: String) -> Result<()> {
    with_folio(&state, |f| f.trash_whiteboard(&path))
}

/// After a Note in `project` was renamed or moved: rewrites the Note cards that name `from`
/// (Project-relative; a folder carries everything under it) to name `to`. Returns how many
/// Whiteboards were rewritten.
#[tauri::command]
#[specta::specta]
pub fn whiteboards_follow_rename(
    state: State<AppState>,
    project: String,
    from: String,
    to: String,
) -> Result<u32> {
    with_folio(&state, |f| {
        f.follow_rename_in_whiteboards(&project, &from, &to)
    })
}
