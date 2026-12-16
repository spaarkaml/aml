import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Which of the Browser's sections are folded away (WP-5.12). A section is open until it is
 * closed, so the record holds only the closed ones and a section nobody has met yet is shown.
 *
 * Per device and nowhere else (ADR-004): what a person keeps folded is a habit of this
 * window, not a fact about the Folio.
 */
interface SectionsState {
  closed: Record<string, true>;
  toggle: (id: string) => void;
  /** Opens a section, for something inside it that has to be seen (a name being typed). */
  show: (id: string) => void;
}

export const useSectionsStore = create<SectionsState>()(
  persist(
    (set) => ({
      closed: {},
      toggle: (id) =>
        set((s) => {
          const { [id]: was, ...rest } = s.closed;
          return { closed: was ? rest : { ...rest, [id]: true } };
        }),
      show: (id) =>
        set((s) => {
          if (!s.closed[id]) return s;
          const { [id]: _was, ...rest } = s.closed;
          return { closed: rest };
        }),
    }),
    { name: "aml.browser.sections", version: 1 },
  ),
);

/** Whether the section is open, for a component. */
export const useSectionOpen = (id: string): boolean => useSectionsStore((s) => !s.closed[id]);
