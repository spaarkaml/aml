import { useState } from "react";
import { ContextMenu, type MenuItem } from "@/features/folio/ContextMenu";
import { useWhiteboardStore } from "./store";

/**
 * The way to a Project's Whiteboards from its Binder (WP-7.7): one button, which lists them
 * and offers a new one. It is the whole of what the Binder knows about Whiteboards.
 */
export function WhiteboardsButton({ project }: { project: string }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const list = useWhiteboardStore((s) => (s.listOf === project ? s.list : null));
  const board = () => useWhiteboardStore.getState();

  const items: MenuItem[] = [
    ...(list ?? []).map((w) => ({ label: w.name, run: () => void board().open(w.path) })),
    { label: "New Whiteboard…", run: () => void board().begin(project) },
  ];

  return (
    <>
      <button
        type="button"
        title="Freeform canvases of ideas, Note cards and links, kept in this Project"
        onClick={(e) => {
          // Read again as it is asked for: one may have arrived from the other machine.
          void board().refresh(project);
          const box = e.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4 });
        }}
        data-testid="open-whiteboards"
      >
        Whiteboards
      </button>
      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />
      ) : null}
    </>
  );
}
