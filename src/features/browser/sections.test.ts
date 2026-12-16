import { useSectionsStore } from "./sections";

beforeEach(() => useSectionsStore.setState({ closed: {} }));

describe("the Browser's sections", () => {
  it("are open until they are closed, and closing is remembered by name", () => {
    expect(useSectionsStore.getState().closed.binder).toBeUndefined();
    useSectionsStore.getState().toggle("binder");
    expect(useSectionsStore.getState().closed).toEqual({ binder: true });
    useSectionsStore.getState().toggle("views");
    expect(Object.keys(useSectionsStore.getState().closed).sort()).toEqual(["binder", "views"]);
    useSectionsStore.getState().toggle("binder");
    expect(useSectionsStore.getState().closed).toEqual({ views: true });
  });

  it("can be opened for something that has to be seen, and opening an open one is no change", () => {
    useSectionsStore.getState().toggle("binder");
    useSectionsStore.getState().show("binder");
    expect(useSectionsStore.getState().closed).toEqual({});
    const before = useSectionsStore.getState();
    useSectionsStore.getState().show("binder");
    expect(useSectionsStore.getState()).toBe(before);
  });
});
