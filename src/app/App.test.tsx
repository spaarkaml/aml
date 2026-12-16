import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { LAYOUT_DEFAULTS, useLayoutStore } from "@/features/layout/store";
import { App } from "./App";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("@/ipc", () => ({
  commands: {
    appInfo: vi.fn().mockResolvedValue({
      name: "AML",
      version: "0.1.0",
      platform: "test",
      arch: "x",
      debug: true,
    }),
    folioCurrent: vi.fn().mockResolvedValue({ status: "ok", data: null }),
    // No recents: a first run, which is the only time Welcome is the launch screen.
    folioRecent: vi.fn().mockResolvedValue([]),
    syncStatus: vi
      .fn()
      .mockResolvedValue({ status: "ok", data: { enabled: false, devices: [], folders: [] } }),
  },
  events: { folioChanged: { listen: vi.fn().mockResolvedValue(() => undefined) } },
}));

// Each Layout as a device that has never arranged it finds it.
beforeEach(() =>
  useLayoutStore.setState({
    layout: "page",
    ...LAYOUT_DEFAULTS.page,
    away: LAYOUT_DEFAULTS.desk,
  }),
);

describe("App shell", () => {
  it("renders wordmark, status info and the pinned Browser on the Page, where it starts", async () => {
    render(<App />);
    // The shell renders nothing in the centre until bootstrap has decided where to land.
    expect(await screen.findByText("A meaningful life")).toBeInTheDocument();
    expect(await screen.findByTestId("app-info")).toHaveTextContent("v0.1.0");
    expect(useLayoutStore.getState().layout).toBe("page");
    expect(screen.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
    expect(screen.queryByTestId("panel-right")).not.toBeInTheDocument();
  });

  it("opens the Context panel as an overlay on the Page, and the backdrop closes it", () => {
    render(<App />);
    fireEvent.click(screen.getByTitle(/Context/));
    expect(screen.getByTestId("panel-right")).toHaveAttribute("data-pinned", "false");
    fireEvent.mouseDown(screen.getByTestId("overlay-backdrop"));
    expect(screen.queryByTestId("panel-right")).not.toBeInTheDocument();
  });

  it("switches to the Desk with the shortcut, which has panels of its own, and back", async () => {
    render(<App />);
    // The Page is arranged: its Browser is closed.
    fireEvent.click(screen.getByTitle(/Browser/));
    expect(screen.queryByTestId("panel-left")).not.toBeInTheDocument();

    const toggle = () => {
      const before = useLayoutStore.getState().layout;
      fireEvent.keyDown(window, { key: "L", metaKey: true, shiftKey: true, ctrlKey: false });
      // non-mac test env: mod = ctrl
      fireEvent.keyDown(window, { key: "L", ctrlKey: true, shiftKey: true });
      return waitFor(() => expect(useLayoutStore.getState().layout).not.toBe(before));
    };

    // The Desk has both of its panels pinned, whatever the Page's are doing.
    await toggle();
    expect(useLayoutStore.getState().layout).toBe("desk");
    expect(screen.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
    expect(screen.getByTestId("panel-right")).toHaveAttribute("data-pinned", "true");
    expect(screen.getByTestId("layout-toggle")).toHaveTextContent("Desk");

    // And the Page is as it was left.
    await toggle();
    expect(useLayoutStore.getState().layout).toBe("page");
    expect(screen.queryByTestId("panel-left")).not.toBeInTheDocument();
    expect(screen.queryByTestId("panel-right")).not.toBeInTheDocument();
  });

  it("opens the command palette from the top bar", () => {
    render(<App />);
    fireEvent.click(screen.getByTitle(/Commands/));
    expect(screen.getByTestId("palette-input")).toBeInTheDocument();
  });
});
