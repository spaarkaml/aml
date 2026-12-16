import { isMac } from "@/lib/platform";

/**
 * A command is anything a user can trigger from the Command Palette or a shortcut.
 * Shortcut grammar: "mod+shift+e", "mod+k", "escape". `mod` is ⌘ on macOS, Ctrl elsewhere.
 */
export interface Command {
  id: string;
  title: string;
  group?: string;
  shortcut?: string;
  /** When true the shortcut fires even while a text field has focus. */
  global?: boolean;
  /** Not listed in the palette (shortcut-only, e.g. "Go to Tab 3"). */
  hidden?: boolean;
  /**
   * Where the shortcut applies. Elsewhere the key is not this command's and is left alone —
   * which is what lets the Desk have the arrow keys without taking them from the Page.
   */
  when?: () => boolean;
  run: () => void;
}

const MOD_KEYS = new Set(["mod", "ctrl", "alt", "shift", "meta"]);

export function parseShortcut(shortcut: string): { mods: Set<string>; key: string } {
  const parts = shortcut
    .toLowerCase()
    .split("+")
    .map((p) => p.trim());
  const mods = new Set(parts.filter((p) => MOD_KEYS.has(p)));
  const key = parts.find((p) => !MOD_KEYS.has(p)) ?? "";
  return { mods, key };
}

export function matchShortcut(shortcut: string, e: KeyboardEvent, mac: boolean = isMac): boolean {
  const { mods, key } = parseShortcut(shortcut);
  const wantMod = mods.has("mod");
  const wantCtrl = mods.has("ctrl") || (wantMod && !mac);
  const wantMeta = mods.has("meta") || (wantMod && mac);
  if (e.ctrlKey !== wantCtrl) return false;
  if (e.metaKey !== wantMeta) return false;
  if (e.shiftKey !== mods.has("shift")) return false;
  if (e.altKey !== mods.has("alt")) return false;
  // The Space bar's key is a space, which cannot be written in a shortcut.
  return (e.key === " " ? "space" : e.key.toLowerCase()) === key;
}

export function formatShortcut(shortcut: string, mac: boolean = isMac): string {
  const { mods, key } = parseShortcut(shortcut);
  const label = (k: string) => {
    if (k === "escape") return "Esc";
    if (k === "enter") return "↩";
    if (k === "space") return "Space";
    if (k === "arrowup") return "↑";
    if (k === "arrowdown") return "↓";
    if (k === "arrowleft") return "←";
    if (k === "arrowright") return "→";
    return k.length === 1 ? k.toUpperCase() : k;
  };
  if (mac) {
    const glyphs = [
      mods.has("ctrl") ? "⌃" : "",
      mods.has("alt") ? "⌥" : "",
      mods.has("shift") ? "⇧" : "",
      mods.has("mod") || mods.has("meta") ? "⌘" : "",
    ].join("");
    return `${glyphs}${label(key)}`;
  }
  const words = [
    mods.has("mod") || mods.has("ctrl") ? "Ctrl" : "",
    mods.has("alt") ? "Alt" : "",
    mods.has("shift") ? "Shift" : "",
    mods.has("meta") ? "Win" : "",
  ].filter(Boolean);
  return [...words, label(key)].join("+");
}

type Listener = () => void;

export class CommandRegistry {
  private readonly map = new Map<string, Command>();
  private readonly listeners = new Set<Listener>();
  private cache: Command[] = [];
  private dirty = true;
  /** Per-device rebindings: a string replaces the default, null unbinds it (WP-2.9). */
  private overrides: Record<string, string | null> = {};

  /** Replaces every rebinding at once; the keymap store owns this map. */
  setOverrides(overrides: Record<string, string | null>): void {
    this.overrides = overrides;
    this.emit();
  }

  /** The shortcut a command answers to now: its rebinding if it has one, else its default. */
  shortcutOf(command: Command | string): string | undefined {
    const c = typeof command === "string" ? this.map.get(command) : command;
    if (!c) return undefined;
    const override = this.overrides[c.id];
    if (override === null) return undefined;
    return override ?? c.shortcut;
  }

  /** True when this command's shortcut is not the one it shipped with. */
  isRebound(id: string): boolean {
    return this.overrides[id] !== undefined;
  }

  register(...cmds: Command[]): () => void {
    for (const c of cmds) {
      if (this.map.has(c.id)) throw new Error(`command already registered: ${c.id}`);
      this.map.set(c.id, c);
    }
    this.emit();
    return () => {
      for (const c of cmds) this.map.delete(c.id);
      this.emit();
    };
  }

  get(id: string): Command | undefined {
    return this.map.get(id);
  }

  /** Every registered command, hidden ones included (the keymap has to see those too). */
  all(): Command[] {
    return [...this.map.values()];
  }

  /** Sorted list; the same array instance is returned until the registry changes. */
  list(): Command[] {
    if (this.dirty) {
      this.cache = [...this.map.values()]
        .filter((c) => !c.hidden)
        .sort((a, b) => a.title.localeCompare(b.title));
      this.dirty = false;
    }
    return this.cache;
  }

  run(id: string): boolean {
    const c = this.map.get(id);
    if (!c) return false;
    c.run();
    return true;
  }

  /** Returns the first command whose shortcut matches the event. */
  forEvent(e: KeyboardEvent, inTextField: boolean): Command | undefined {
    for (const c of this.map.values()) {
      const shortcut = this.shortcutOf(c);
      if (!shortcut) continue;
      if (inTextField && !c.global) continue;
      if (matchShortcut(shortcut, e) && (c.when?.() ?? true)) return c;
    }
    return undefined;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.dirty = true;
    for (const fn of this.listeners) fn();
  }
}

export const commandRegistry = new CommandRegistry();
