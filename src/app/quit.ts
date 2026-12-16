import { useEditorStore } from "@/features/editor/store";
import { leaveFolio } from "@/features/folio/store";

/** The longest a closing window waits. A disk that never answers must not keep AML open. */
export const QUIT_WAIT_MS = 3000;

/** Saves everything still unsaved, or gives up after `QUIT_WAIT_MS`. Never throws. */
export async function saveBeforeQuit(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((done) => {
    timer = setTimeout(done, QUIT_WAIT_MS);
  });
  await Promise.race([leaveFolio().catch(() => undefined), limit]);
  clearTimeout(timer);
}

/**
 * A note is written a second after the last key, so closing the window straight after typing
 * used to lose that second. Tauri holds the window open until the handler has finished, and
 * closes it then. Looking away from the window saves the note too, which covers the ways out
 * that never ask the window: a shutdown, or Quit from the Dock.
 */
export function watchQuit(): () => void {
  const onBlur = () => void useEditorStore.getState().flush();
  window.addEventListener("blur", onBlur);

  let off: (() => void) | undefined;
  let stopped = false;
  if ("__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(() => saveBeforeQuit()))
      .then((unlisten) => {
        if (stopped) unlisten();
        else off = unlisten;
      })
      // No window to ask (the browser tests): it closes as it always did.
      .catch(() => undefined);
  }
  return () => {
    stopped = true;
    window.removeEventListener("blur", onBlur);
    off?.();
  };
}
