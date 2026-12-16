//! AML core. Rust owns all file-system, indexing and sidecar work; the webview
//! only talks to it through the commands collected here (ADR-001).

mod bible;
mod boundings;
mod commands;
mod config;
mod conflicts;
mod folio;
mod front_matter;
mod index;
mod note_types;
mod project;
mod sidecar;
mod snapshots;
mod spell;
mod state;
mod templates;
mod update;
mod views;
mod whiteboards;

use tauri_specta::{collect_commands, collect_events, Builder};

/// The single registry of commands and events exposed to the UI.
/// `cargo test` re-exports `src/ipc/bindings.ts` from this (see `tests::export_bindings`).
fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::app::app_info,
            commands::folio::folio_open,
            commands::folio::folio_create,
            commands::folio::folio_close,
            commands::folio::folio_current,
            commands::folio::folio_recent,
            commands::folio::folio_tree,
            commands::folio::note_read,
            commands::folio::note_write,
            commands::folio::entry_create_note,
            commands::folio::entry_create_folder,
            commands::folio::entry_rename,
            commands::folio::entry_trash,
            commands::folio::asset_write,
            commands::folio::asset_resolve,
            commands::folio::asset_import,
            commands::folio::asset_read_text,
            commands::folio::asset_write_text,
            commands::conflicts::conflicts_list,
            commands::conflicts::conflict_read,
            commands::conflicts::conflict_resolve,
            commands::snapshots::snapshots_list,
            commands::snapshots::snapshot_read,
            commands::snapshots::snapshot_take,
            commands::snapshots::snapshot_restore,
            commands::snapshots::snapshots_usage,
            commands::index::folio_index,
            commands::index::index_status,
            commands::index::index_rebuild,
            commands::index::index_search,
            commands::index::graph_build,
            commands::links::link_resolve,
            commands::links::link_rename_preview,
            commands::links::link_rename_apply,
            commands::links::backlinks,
            commands::links::unlinked_mentions,
            commands::links::link_mention_apply,
            commands::tags::tags_list,
            commands::tags::tag_notes,
            commands::search::search_query,
            commands::views::views_list,
            commands::views::view_write,
            commands::views::view_delete,
            commands::views::view_rows,
            commands::views::view_cell_write,
            commands::boundings::boundings_list,
            commands::boundings::bounding_create,
            commands::boundings::bounding_update,
            commands::boundings::bounding_delete,
            commands::boundings::bounding_add,
            commands::boundings::bounding_remove,
            commands::project::projects_list,
            commands::project::project_read,
            commands::project::project_create,
            commands::project::project_write,
            commands::project::project_order,
            commands::project::project_include,
            commands::project::project_card_write,
            commands::project::project_threads_write,
            commands::project::project_note_threads,
            commands::project::project_thread_rename,
            commands::project::project_of_note,
            commands::project::project_bible_create,
            commands::project::project_appearances,
            commands::config::appearance_read,
            commands::config::appearance_write,
            commands::config::preferences_read,
            commands::config::preferences_write,
            commands::note_types::types_list,
            commands::note_types::types_by_note,
            commands::note_types::type_write,
            commands::templates::templates_list,
            commands::templates::note_from_template,
            commands::templates::daily_note,
            commands::templates::daily_dates,
            commands::spell::spell_check,
            commands::spell::spell_suggest,
            commands::spell::spell_add,
            commands::spell::spell_ignore,
            commands::sync::sync_status,
            commands::sync::sync_enable,
            commands::sync::sync_disable,
            commands::sync::sync_add_device,
            commands::sync::sync_remove_device,
            commands::sync::sync_accept_folder,
            commands::sync::sync_share_folder,
            commands::sync::sync_is_synced_path,
            commands::sync::sync_log_tail,
            commands::sync::sync_open_gui,
            commands::update::update_check,
            commands::update::update_install,
            commands::whiteboards::whiteboards_list,
            commands::whiteboards::whiteboard_new,
            commands::whiteboards::whiteboard_read,
            commands::whiteboards::whiteboard_write,
            commands::whiteboards::whiteboard_rename,
            commands::whiteboards::whiteboard_trash,
            commands::whiteboards::whiteboards_follow_rename,
        ])
        .events(collect_events![
            folio::watch::FolioChanged,
            commands::index::IndexProgress,
            commands::update::UpdateProgress
        ])
}

fn export_bindings(builder: &Builder<tauri::Wry>) {
    builder
        .export(
            specta_typescript::Typescript::default()
                .header("// Generated by tauri-specta from src-tauri. Do not edit by hand.\n"),
            "../src/ipc/bindings.ts",
        )
        .expect("failed to export TypeScript bindings");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = specta_builder();

    #[cfg(debug_assertions)]
    export_bindings(&builder);

    tauri::Builder::default()
        .manage(state::AppState::default())
        .manage(update::Pending::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app);
            #[cfg(target_os = "macos")]
            install_mac_menu(app.handle())?;
            log::info!("AML {} starting", env!("CARGO_PKG_VERSION"));
            // The sidecar can take seconds to answer; never block the window from appearing.
            let handle = app.handle().clone();
            std::thread::spawn(move || commands::sync::autostart(&handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building AML")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                commands::sync::shutdown(app);
            }
        });
}

/// macOS menu bar without the default "Close Window" (⌘W), which AML uses to close a tab.
/// The Edit menu stays: on macOS, clipboard shortcuts in the webview route through it.
#[cfg(target_os = "macos")]
fn install_mac_menu(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
    use tauri::Manager;
    // Not the system's own Quit, which ends the process without asking the window: closing the
    // window lets `app/quit.ts` write out what was typed in the last second first.
    let quit = MenuItemBuilder::with_id("quit", "Quit AML")
        .accelerator("Cmd+Q")
        .build(app)?;
    app.on_menu_event(|app, event| {
        if event.id().as_ref() == "quit" {
            match app.get_webview_window("main") {
                Some(window) if window.close().is_ok() => {}
                _ => app.exit(0),
            }
        }
    });
    let app_menu = SubmenuBuilder::new(app, "AML")
        .about(None)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(&quit)
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let window = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .separator()
        .fullscreen()
        .build()?;
    let menu = MenuBuilder::new(app)
        .item(&app_menu)
        .item(&edit)
        .item(&window)
        .build()?;
    app.set_menu(menu)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Regenerates the TypeScript bindings. CI fails if this changes a tracked file.
    #[test]
    fn export_bindings_is_current() {
        export_bindings(&specta_builder());
    }
}
