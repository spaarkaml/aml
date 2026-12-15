import { useEditorStore } from "@/features/editor/store";
import { useFolioStore } from "@/features/folio/store";
import { commands } from "@/ipc";
import { nowTime, todayIso } from "./dates";
import { useDailyStore } from "./store";

/**
 * Capture (WP-5.11): a thought goes into today's note without opening it.
 *
 * The cost of writing an idea down is what decides whether it is written down. Opening a
 * note, finding the end of it and coming back is several steps too many when the idea arrived
 * in the middle of something else; this is a line and Enter, and you are still where you were.
 */

/** `text` with `line` added as a list item at the end, one blank line after any prose. */
export function appended(text: string, line: string): string {
  const body = text.replace(/\s+$/, "");
  if (!body) return `- ${line}\n`;
  const last = body.split("\n").pop() ?? "";
  // A list keeps going; anything else gets the blank line markdown needs before a list.
  const gap = /^\s*[-*+] /.test(last) ? "\n" : "\n\n";
  return `${body}${gap}- ${line}\n`;
}

/** Adds `thought` to today's Daily note, making the note if need be. Returns its path. */
export async function captureToToday(thought: string): Promise<string | null> {
  const line = thought.replace(/\s+/g, " ").trim();
  if (!line) return null;
  const date = todayIso();
  const daily = await commands.dailyNote(date, nowTime());
  if (daily.status !== "ok") return null;
  const { path, created } = daily.data;

  // Today's note may be open with edits not yet on disk; they go first, so the line is added
  // to what the note actually says and the write does not trip over AML's own text.
  const editor = useEditorStore.getState();
  if (editor.path === path && editor.dirty) await editor.saveNow();

  const note = await commands.noteRead(path);
  if (note.status !== "ok") return null;
  const saved = await commands.noteWrite(path, appended(note.data.text, line), note.data.mtime);
  if (saved.status !== "ok") return null;

  useEditorStore.getState().noteChangedOnDisk(path);
  if (created) await useFolioStore.getState().refreshTree();
  void useDailyStore.getState().refresh();
  return path;
}
