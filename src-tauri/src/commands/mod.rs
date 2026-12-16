//! Tauri commands exposed to the UI. Every command is registered in `lib.rs`
//! via `collect_commands!` and exported to `src/ipc/bindings.ts` by tauri-specta.
//! Hand-written IPC on the TypeScript side is forbidden (ADR-002).

pub mod app;
pub mod boundings;
pub mod config;
pub mod conflicts;
pub mod folio;
pub mod index;
pub mod links;
pub mod note_types;
pub mod project;
pub mod search;
pub mod snapshots;
pub mod spell;
pub mod sync;
pub mod tags;
pub mod templates;
pub mod update;
pub mod views;
pub mod whiteboards;
