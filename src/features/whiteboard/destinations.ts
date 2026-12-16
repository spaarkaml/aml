import { findNode } from "@/features/folio/store";
import { nameFor } from "@/features/project/appearances";
import { useTypesStore } from "@/features/types/store";
import type { Project, TreeNode } from "@/ipc";
import { BIBLE_TYPES, type Destination } from "./notes";

/** One place a Note made from an idea can go, with what to call it. */
export interface Place {
  label: string;
  destination: Destination;
}

/**
 * Where a Note made from an idea can go: the top of the Project, any of its parts, or — when
 * there is a story bible — one of its Types, through that Type's Template. Said once, for the
 * bar under the stage and for the Context panel on the Desk.
 */
export function destinationsFor(project: Project, tree: TreeNode[]): Place[] {
  const places: Place[] = [
    { label: "A document in the Project", destination: { kind: "part", rel: "" } },
    ...project.binder
      .filter((item) => item.kind === "folder")
      .map((item) => ({
        label: `A document in ${item.rel}`,
        destination: { kind: "part", rel: item.rel } as Destination,
      })),
  ];
  if (project.bible) {
    // The Types a story bible starts with, and any other its folder has been given since —
    // the same ones the Appearances screen offers.
    const folders = (findNode(tree, project.bible)?.children ?? [])
      .filter((child) => child.kind === "folder")
      .map((child) => child.name);
    const seen = new Set<string>();
    for (const type of [...BIBLE_TYPES, ...folders]) {
      if (seen.has(type.toLowerCase())) continue;
      seen.add(type.toLowerCase());
      const known = useTypesStore.getState().find(type);
      places.push({
        label: `Story bible: ${known?.name ?? nameFor(type)}`,
        destination: { kind: "bible", type },
      });
    }
  }
  return places;
}
