import { useEffect } from "react";
import { useBrowserStore } from "@/features/folio/browserStore";
import { BinderPanel } from "@/features/project/BinderPanel";
import { useProjectStore } from "@/features/project/store";
import { Section } from "./Section";
import { useSectionsStore } from "./sections";

/**
 * The Project's Binder as a fold of the Browser (WP-5.12). The Binder itself is unchanged —
 * its rows, its add fields, its menu — and on the Desk its rows select where on the Page they
 * open.
 */
export function BinderSection({
  query = "",
  folioBelow = false,
}: {
  query?: string;
  folioBelow?: boolean;
}) {
  const project = useProjectStore((s) => s.project);
  const renaming = useBrowserStore((s) => s.renaming);

  // A name being asked for (F2, a new note) is asked for on its row in the Binder, so the fold
  // opens for it: a field in a closed fold is a rename that never ends.
  useEffect(() => {
    if (renaming) useSectionsStore.getState().show("binder");
  }, [renaming]);

  if (!project) return null;
  const documents = project.binder.filter((i) => i.kind === "note").length;
  return (
    <Section id="binder" title="Binder" count={documents} forceOpen={query !== ""}>
      <BinderPanel filter={query} folioBelow={folioBelow} />
    </Section>
  );
}
