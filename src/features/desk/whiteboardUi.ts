import { create } from "zustand";

/**
 * Two controls of the Whiteboard lens that live in the path bar and act on the centre: the
 * Note picker the *Place a Note…* button opens over the canvas. Not persisted, not shared with
 * anything else — it is the bar and the lens agreeing about one open/closed.
 */
interface WhiteboardUi {
  picking: boolean;
  setPicking: (picking: boolean) => void;
}

export const useWhiteboardUi = create<WhiteboardUi>()((set) => ({
  picking: false,
  setPicking: (picking) => set({ picking }),
}));
