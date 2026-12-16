import {
  LAYOUT_DEFAULTS,
  MAX_PANEL_WIDTH,
  MIN_PANEL_WIDTH,
  migrateLayout,
  useLayoutStore,
} from "./store";

const s = () => useLayoutStore.getState();

beforeEach(() =>
  useLayoutStore.setState({
    layout: "page",
    ...LAYOUT_DEFAULTS.page,
    away: LAYOUT_DEFAULTS.desk,
  }),
);

describe("layout store", () => {
  it("starts on the Page with the Browser pinned; the Desk pins both panels", () => {
    expect(s().layout).toBe("page");
    expect(s().left).toMatchObject({ open: true, pinned: true });
    expect(s().right.open).toBe(false);
    s().toggleLayout();
    expect(s().layout).toBe("desk");
    expect(s().left).toMatchObject({ open: true, pinned: true });
    expect(s().right).toMatchObject({ open: true, pinned: true });
  });

  it("each Layout keeps its own panels across a visit to the other", () => {
    // The Page is arranged one way …
    s().setPinned("left", false);
    s().togglePanel("left");
    s().setWidth("right", 400);
    const page = { left: s().left, right: s().right };
    expect(page.left).toMatchObject({ open: false, pinned: false });

    // … the Desk another …
    s().setLayout("desk");
    s().togglePanel("right");
    s().setWidth("left", 300);
    const desk = { left: s().left, right: s().right };
    expect(desk.right.open).toBe(false);
    expect(desk.left.width).toBe(300);

    // … and each is as it was left, however often you go between them.
    s().setLayout("page");
    expect({ left: s().left, right: s().right }).toEqual(page);
    s().toggleLayout();
    expect({ left: s().left, right: s().right }).toEqual(desk);
    s().toggleLayout();
    expect({ left: s().left, right: s().right }).toEqual(page);
  });

  it("setting the Layout already in front changes nothing", () => {
    s().setWidth("left", 333);
    s().setLayout("page");
    expect(s().layout).toBe("page");
    expect(s().left.width).toBe(333);
  });

  it("toggling a panel opens it as an overlay without pinning", () => {
    s().togglePanel("right");
    expect(s().right.open).toBe(true);
    expect(s().right.pinned).toBe(false);
  });

  it("closeOverlays keeps pinned panels open", () => {
    s().togglePanel("right");
    s().closeOverlays();
    expect(s().right.open).toBe(false);
    expect(s().left.open).toBe(true);
  });

  it("pinning a closed panel opens it", () => {
    s().setPinned("left", false);
    s().togglePanel("left");
    s().setPinned("left", true);
    expect(s().left).toMatchObject({ open: true, pinned: true });
  });

  it("moves a device off a left view that no longer exists (WP-3.10)", () => {
    // Tags live under Search now, and the Daily strip under the Folio tree.
    expect(migrateLayout({ leftView: "tags" }, 1).leftView).toBe("search");
    expect(migrateLayout({ leftView: "daily" }, 1).leftView).toBe("folio");
    // The three that stayed are left alone, as is anything already migrated.
    expect(migrateLayout({ leftView: "boundings" }, 1).leftView).toBe("boundings");
    expect(migrateLayout({ leftView: "tags" }, 2).leftView).toBe("tags");
    expect(migrateLayout({}, 1).leftView).toBe("folio");
  });

  it("lands a device from the old `desk` on the Page, with its Browser pinned as it was (WP-5.12)", () => {
    const old = {
      layout: "desk",
      left: { open: true, pinned: true, width: 312 },
      right: { open: true, pinned: false, width: 340 },
      leftView: "boundings",
    };
    const now = migrateLayout(old, 2);
    // Nobody is moved onto the new Desk by an update.
    expect(now.layout).toBe("page");
    expect(now.left).toEqual(old.left);
    expect(now.right).toEqual(old.right);
    expect(now.leftView).toBe("boundings");
    // The Desk has never been arranged on this device, so it waits with its defaults.
    expect(now.away).toEqual(LAYOUT_DEFAULTS.desk);
  });

  it("keeps a device that was on the old `page` exactly where it was", () => {
    const old = {
      layout: "page",
      left: { open: false, pinned: false, width: 260 },
      right: { open: false, pinned: false, width: 320 },
      leftView: "folio",
    };
    const now = migrateLayout(old, 2);
    expect(now.layout).toBe("page");
    expect(now.left).toEqual(old.left);
    expect(now.right).toEqual(old.right);
    expect(now.away).toEqual(LAYOUT_DEFAULTS.desk);
  });

  it("migrates from the first version in one go, and leaves the current one alone", () => {
    const first = migrateLayout({ layout: "desk", leftView: "tags" }, 1);
    expect(first).toMatchObject({ layout: "page", leftView: "search" });
    expect(first.left).toEqual(LAYOUT_DEFAULTS.page.left);
    const current = { layout: "desk", away: LAYOUT_DEFAULTS.page, ...LAYOUT_DEFAULTS.desk };
    expect(migrateLayout(current, 3)).toEqual(current);
  });

  it("clamps widths", () => {
    s().setWidth("left", 10);
    expect(s().left.width).toBe(MIN_PANEL_WIDTH);
    s().setWidth("left", 9999);
    expect(s().left.width).toBe(MAX_PANEL_WIDTH);
  });
});
