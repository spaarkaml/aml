/**
 * The stage's panel, for whoever has just finished with something beside it. A menu that
 * closes takes the focus with it, and keys typed at nothing reach nobody — Escape least of
 * all, which would then close the screen instead of letting go of the selection. So a press
 * on the toolbar or a choice from a menu hands the keys back to the Whiteboard.
 */
let panel: HTMLElement | null = null;

/** Called by the stage as it mounts and unmounts. */
export function stageIs(el: HTMLElement | null): void {
  panel = el;
}

export function focusStage(): void {
  panel?.focus();
}

/** Whether a stage is on screen: where the view is looking is only known while one is. */
export function stageShown(): boolean {
  return panel !== null;
}
