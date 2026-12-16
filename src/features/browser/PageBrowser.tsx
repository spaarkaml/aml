import { useEffect } from "react";
import { useBrowserStore } from "@/features/folio/browserStore";
import { FolioTree } from "@/features/folio/FolioTree";
import { binderShows } from "@/features/project/project";
import { useProjectStore } from "@/features/project/store";
import { BinderSection } from "./BinderSection";
import { Section } from "./Section";
import { useSectionsStore } from "./sections";

/**
 * The Browser's first tab on the Page, with a Project entered (WP-5.12): the Binder at the
 * top and the whole Folio beneath it, each folding. Entering a Project used to put every
 * other note behind *‹ Folio*, which made a note beside the book — a reference, a letter —
 * a trip out and back.
 */
export function PageBrowser() {
  const renaming = useBrowserStore((s) => s.renaming);
  const project = useProjectStore((s) => s.project);
  // A name asked for on a note outside the book is asked for in the tree, so its fold opens.
  useEffect(() => {
    if (renaming && project && !binderShows(project, renaming)) {
      useSectionsStore.getState().show("folio");
    }
  }, [renaming, project]);

  return (
    <div data-testid="page-browser">
      <BinderSection folioBelow />
      <Section id="folio" title="Folio">
        <FolioTree />
      </Section>
    </div>
  );
}
