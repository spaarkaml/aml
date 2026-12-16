import { useEffect } from "react";
import { useAppearanceStore } from "@/features/appearance/store";
import { useBoundingsStore } from "@/features/boundings/store";
import { useDailyStore } from "@/features/daily/store";
import { useEditorStore } from "@/features/editor/store";
import { useBrowserStore } from "@/features/folio/browserStore";
import { useFolioStore } from "@/features/folio/store";
import { useProjectStore } from "@/features/project/store";
import { useQuickOpenStore } from "@/features/quickopen/store";
import { useSettingsStore } from "@/features/settings/store";
import { useTagsStore } from "@/features/tags/store";
import { useTemplatesStore } from "@/features/templates/store";
import { useTypesStore } from "@/features/types/store";
import { useViewsStore } from "@/features/views/store";
import { useTabsStore } from "./store";

/**
 * Glue between the Folio, the tab list and the single editor instance:
 * - the tabs store follows the open Folio (per-Folio tab lists, restored on reopen);
 * - the editor follows the active tab, closing a tab whose note no longer exists — or, while
 *   the Desk has a note selected, that note, which is shown without a tab (WP-5.12).
 * Mount once in App.
 */
export function useTabsSync(): void {
  const root = useFolioStore((s) => s.folio?.root ?? null);
  const shown = useTabsStore(
    (s) => s.transient ?? (s.folioRoot ? (s.byFolio[s.folioRoot]?.active ?? null) : null),
  );

  useEffect(() => {
    useTabsStore.getState().setFolio(root);
    useBrowserStore.getState().setRoot(root);
    useProjectStore.getState().setRoot(root);
    if (root) {
      void useQuickOpenStore.getState().refresh();
      void useTagsStore.getState().refresh();
      void useTypesStore.getState().refresh();
      void useDailyStore.getState().refresh();
      void useTemplatesStore.getState().refresh();
      void useBoundingsStore.getState().refresh();
      void useViewsStore.getState().refresh();
      void useAppearanceStore.getState().load();
      void useSettingsStore.getState().load();
    } else {
      useQuickOpenStore.getState().clear();
      useTagsStore.getState().clear();
      useTypesStore.getState().clear();
      useDailyStore.getState().clear();
      useTemplatesStore.getState().clear();
      useBoundingsStore.getState().clear();
      useViewsStore.getState().clear();
      useProjectStore.getState().clear();
      useAppearanceStore.getState().clear();
      useSettingsStore.getState().clear();
    }
  }, [root]);

  useEffect(() => {
    const editor = useEditorStore.getState();
    if (shown === editor.path) {
      // Wanted after all: a note still being read for a selection that has moved back is
      // not to arrive on top of this one.
      editor.stay();
      return;
    }
    if (!shown) {
      void editor.close();
      return;
    }
    void editor.open(shown).then((ok) => {
      if (ok) return;
      const tabs = useTabsStore.getState();
      // A note that is not there cannot be shown: a selection lets go of it, a tab closes.
      if (tabs.transient === shown) tabs.setTransient(null);
      else if (tabs.current().active === shown) tabs.close(shown);
    });
  }, [shown]);
}
