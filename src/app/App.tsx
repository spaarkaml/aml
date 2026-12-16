import { useEffect, useState } from "react";
import { ShortcutsDialog } from "@/features/commands/ShortcutsDialog";
import { ConflictsScreen } from "@/features/conflicts/ConflictsScreen";
import { DiagramScreen } from "@/features/diagram/DiagramScreen";
import { NoteEditor } from "@/features/editor/NoteEditor";
import { useEditorStore } from "@/features/editor/store";
import { useFolioStore } from "@/features/folio/store";
import { useFolioEvents } from "@/features/folio/useFolioEvents";
import { Welcome } from "@/features/folio/Welcome";
import { GraphScreen } from "@/features/graph/GraphScreen";
import { HistoryScreen } from "@/features/history/HistoryScreen";
import { RenameLinksDialog } from "@/features/links/RenameLinksDialog";
import { watchScreens } from "@/features/navigation/screens";
import { Overview } from "@/features/overview/Overview";
import { ProjectScreen } from "@/features/project/ProjectScreen";
import { useProjectStore } from "@/features/project/store";
import { useTabsSync } from "@/features/tabs/useTabsSync";
import { UpdateScreen } from "@/features/update/UpdateScreen";
import { useViewsStore } from "@/features/views/store";
import { ViewScreen } from "@/features/views/ViewScreen";
import { useWhiteboardStore } from "@/features/whiteboard/store";
import { WhiteboardScreen } from "@/features/whiteboard/WhiteboardScreen";
import { watchWhiteboards } from "@/features/whiteboard/watch";
import { type AppInfo, commands } from "@/ipc";
import { registerShellCommands } from "./commands";
import { watchQuit } from "./quit";
import { ContextPanel } from "./shell/ContextPanel";
import { LeftPanel } from "./shell/LeftPanel";
import { Shell } from "./shell/Shell";

registerShellCommands();

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const folio = useFolioStore((s) => s.folio);
  const booted = useFolioStore((s) => s.booted);
  const bootstrap = useFolioStore((s) => s.bootstrap);
  const notePath = useEditorStore((s) => s.path);
  const projectScreen = useProjectStore((s) => (s.project ? s.screen : null));
  const viewOpen = useViewsStore((s) => s.view !== null);
  const whiteboardOpen = useWhiteboardStore((s) => s.path !== null || s.naming !== null);
  useFolioEvents();
  useTabsSync();
  // Screens are places: Back returns to the one a note was opened from, Escape closes one.
  useEffect(() => watchScreens(), []);
  // What was typed in the last second is on disk before the window goes.
  useEffect(() => watchQuit(), []);
  // A Whiteboard's palette commands, the Notes its cards stand for, and renames (WP-7.7).
  useEffect(() => watchWhiteboards(), []);

  useEffect(() => {
    commands.appInfo().then(setInfo);
  }, []);

  // Runs once, before anything decides what to render: bootstrap reopens the Folio you were
  // last in, and rendering Welcome first would flash a screen you are not meant to see again.
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <Shell info={info} left={<LeftPanel />} right={<ContextPanel />}>
      {!booted ? null : folio ? (
        whiteboardOpen ? (
          <WhiteboardScreen />
        ) : viewOpen ? (
          <ViewScreen />
        ) : projectScreen ? (
          <ProjectScreen />
        ) : notePath ? (
          <NoteEditor />
        ) : (
          <Overview />
        )
      ) : (
        <Welcome />
      )}
      <RenameLinksDialog />
      <ShortcutsDialog />
      <GraphScreen />
      <DiagramScreen />
      <ConflictsScreen />
      <HistoryScreen />
      <UpdateScreen info={info} />
    </Shell>
  );
}
