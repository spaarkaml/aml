import { useEffect, useRef, useState } from "react";
import { DiagramBody } from "./DiagramBody";
import styles from "./DiagramScreen.module.css";
import type { Page, StageExtras, View } from "./editing";
import { editorMarks, stylesheet } from "./format";
import {
  type BoardKind,
  type Box,
  centre,
  contains,
  type Diagram,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  framed,
  GRID,
} from "./model";
import {
  boxBetween,
  isSelected,
  type Movable,
  movable,
  only,
  type Selected,
  type Selection,
  toggle,
  translate,
  union,
  within,
} from "./selection";
import { edgeGeometry, IDEA_TEXT, labelBox, wrapText } from "./shapes";
import { useDiagramStore } from "./store";

/**
 * What the stage needs of whoever owns the drawing — the note's diagram editor, or a
 * Whiteboard (WP-7.7). Written as methods so that an owner whose tools are a narrower set of
 * kinds is still one of these.
 */
export interface StageState extends StageExtras {
  doc: Diagram;
  tool: BoardKind | "select";
  lastKind: BoardKind;
  selection: Selection;
  editing: string | null;
  linking: string | null;
  confirming: boolean;
  home: Page;
  select(selection: Selection): void;
  setEditing(id: string | null): void;
  setLinking(id: string | null): void;
  keepEditing(): void;
  apply(next: Diagram, gesture?: string): void;
  commit(): void;
  place(kind: BoardKind, x: number, y: number): void;
  link(from: string, to: string): void;
  patchNode(id: string, patch: Partial<DiagramNode>, gesture?: string): void;
  patchGroup(id: string, patch: Partial<DiagramGroup>, gesture?: string): void;
}

/** A zustand store, as far as the stage is concerned: something to read and to subscribe to. */
export interface StageStore {
  <T>(selector: (state: StageState) => T): T;
  getState(): StageState;
}

/**
 * The stage with no page (WP-7.7): a Whiteboard. The drawing is the same drawing; what
 * changes is what stands round it — dots in every direction instead of a sheet with edges.
 */
export interface BoardStage {
  /** Note cards whose Note cannot be found just now. Shown, never written to the file. */
  missing?: ReadonlySet<string>;
  /** Told where the stage is looking whenever that changes, so it can be remembered. */
  onView?: (view: View) => void;
}

const HANDLE = 5;
const MIN = 36;
/** How far, in screen pixels, a press may wander and still be a click rather than a drag. */
const SLOP = 3;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 3;
/** How near a link, on screen, a press has to be to mean the link. */
const LINK_REACH = 8;
/** The same, over a group — where a near miss is far more likely to be meant for the group. */
const LINK_REACH_ON_GROUP = 4;
/** How far below a group's top edge its name is drawn, and so where a double-click renames it. */
const GROUP_NAME_BAND = 30;

function snap(v: number): number {
  return Math.round(v / GRID) * GRID;
}

interface Point {
  x: number;
  y: number;
}

type Drag =
  | { mode: "pan"; x: number; y: number }
  | {
      mode: "move";
      /** Where the press landed on screen, to tell a click from a drag. */
      from: Point;
      /** The same place in the drawing, and the drawing as it was: every move is measured from these. */
      origin: Point;
      base: Diagram;
      what: Movable;
      taken: boolean;
      /** What becomes the selection if the press turns into a drag. */
      claim: Selected | null;
      /** What becomes the selection if it does not. */
      collapse: Selected | null;
    }
  | { mode: "resize"; id: string; kind: "node" | "group" }
  | { mode: "link"; from: string }
  | { mode: "marquee"; origin: Point; add: Selection };

/** Safari's pinch, which WebKit reports as events of its own rather than as a wheel. */
interface GestureLike extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

function near(a: Point, b: Point, radius: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= radius;
}

/** Distance from a point to a segment — how an edge, which has no area, is clicked. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function handlesFor(n: DiagramNode): Point[] {
  return [
    { x: n.x + n.w / 2, y: n.y },
    { x: n.x + n.w, y: n.y + n.h / 2 },
    { x: n.x + n.w / 2, y: n.y + n.h },
    { x: n.x, y: n.y + n.h / 2 },
  ];
}

export function isField(el: EventTarget | null): boolean {
  return (
    el instanceof HTMLElement &&
    (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")
  );
}

/** Puts the caret in the inspector's text field with what is there selected, ready to replace. */
export function focusInspectorText(): void {
  // After the frame, because the field belongs to a selection that was made a moment ago.
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "[data-diagram-text]",
    );
    field?.focus();
    field?.select();
  });
}

/**
 * A shape's label, typed where the shape is.
 *
 * An ordinary text field laid exactly over the shape, in the drawing's own type, while the
 * drawn label stands aside. It opens with the text selected, so on a new shape the first key
 * replaces the placeholder and on an old one the first key replaces the name — and the arrow
 * keys are there for anyone who wanted to amend it instead.
 */
function LabelEditor({ node, view, store }: { node: DiagramNode; view: View; store: StageStore }) {
  const field = useRef<HTMLTextAreaElement>(null);
  // An idea is words rather than a name: it opens with the caret after them, to go on.
  const idea = node.kind === "idea";
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    if (idea) el.setSelectionRange(el.value.length, el.value.length);
    else el.select();
  }, [idea]);

  // The same arithmetic the drawing wraps with, so the caret sits where the line will be.
  const box = labelBox(node);
  const inset = box.inset;
  const lines = Math.max(
    1,
    wrapText(node.text, node.w - inset * 2, box.size, idea ? IDEA_TEXT.limit : undefined).length,
  );
  const line = box.line * view.scale;
  const height = node.h * view.scale;
  const above = box.top === null ? Math.max(0, (height - lines * line) / 2) : box.top * view.scale;
  const finish = () => {
    const s = store.getState();
    // Only if this is still the label being edited: placing the next shape has already moved on.
    if (s.editing === node.id) s.setEditing(null);
  };

  return (
    <textarea
      ref={field}
      className={styles.label}
      data-testid="diagram-label"
      aria-label="Label"
      value={node.text}
      spellCheck={false}
      style={{
        left: node.x * view.scale + view.x,
        top: node.y * view.scale + view.y,
        width: node.w * view.scale,
        height,
        padding: `${above}px ${inset * view.scale}px 0`,
        fontSize: box.size * view.scale,
        lineHeight: `${line}px`,
        ...(idea ? { textAlign: box.align, fontWeight: box.weight } : {}),
      }}
      onChange={(e) =>
        store.getState().patchNode(node.id, { text: e.target.value }, `text:node:${node.id}`)
      }
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        const chain = store.getState().chain;
        // Enter finishes, as it does in a table cell; Shift+Enter is how a label gets a
        // second line. Escape is handled with every other field's, by the editor itself.
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          // On a Whiteboard finishing one card starts the next: under it for Return, and
          // beside it and linked from it for Tab.
          if (chain) chain(node.id, "below");
          else finish();
        } else if (e.key === "Tab" && !e.shiftKey && chain) {
          e.preventDefault();
          e.stopPropagation();
          chain(node.id, "linked");
        }
      }}
      onBlur={finish}
    />
  );
}

/**
 * The drawing surface (WP-7.1).
 *
 * The picture is `DiagramBody` — exactly what the exported file contains — and this adds only
 * what an editor needs on top: selection, handles and a grid. Keeping the two apart is what
 * makes the `.svg` in your Folio the thing you were looking at rather than a second rendering
 * of it.
 *
 * All pointer handling is on the root, with hit-testing in `onPointerDown` rather than a
 * handler on every shape: the drawing is then just a drawing, and the order things are picked
 * in — handles, shapes, links, groups, the page — is one list you can read instead of whatever
 * the DOM happened to stack.
 */
export function DiagramStage({
  store = useDiagramStore,
  board,
}: {
  /** Whose drawing this is. The note's diagram editor's, unless told otherwise. */
  store?: StageStore;
  /** Given for a Whiteboard: the same stage, with no page. */
  board?: BoardStage;
}) {
  const doc = store((s) => s.doc);
  const tool = store((s) => s.tool);
  const selection = store((s) => s.selection);
  const editing = store((s) => s.editing);
  const linking = store((s) => s.linking);
  const home = store((s) => s.home);
  const pageless = board !== undefined;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [view, setView] = useState<View>({ scale: 1, x: 40, y: 40 });
  const [ghost, setGhost] = useState<Point | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  /** Space held down turns a drag into a pan, as it does in every drawing program. */
  const [panning, setPanning] = useState(false);
  /** Where the last shape was placed, so the second press of a double-click places nothing. */
  const placed = useRef<{ t: number; x: number; y: number } | null>(null);

  // A drawing opens fitted to the stage rather than in a corner — when it is opened and when
  // it is fitted, never because an edit happened to change its size.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // Whoever asked may already know where to look: the camera this was left with.
    if (home.view) {
      setView(home.view);
      return;
    }
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    const scale = Math.max(
      0.3,
      Math.min(1, (box.width - 48) / home.width, (box.height - 48) / home.height),
    );
    setView({
      scale,
      x: (box.width - home.width * scale) / 2 - home.x * scale,
      y: (box.height - home.height * scale) / 2 - home.y * scale,
    });
  }, [home]);

  // Exposed for e2e only: the stage is one SVG with no element per shape, so the suite has
  // to ask where a shape ended up — the same arrangement `__amlGraphAt` uses for the graph.
  const viewRef = useRef(view);
  viewRef.current = view;
  const onView = board?.onView;
  useEffect(() => {
    onView?.(view);
  }, [onView, view]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    type Where = (id: string) => { x: number; y: number; w: number; h: number } | null;
    (window as unknown as Record<string, Where>)[
      pageless ? "__amlWhiteboardAt" : "__amlDiagramAt"
    ] = (id) => {
      const box = svg.current?.getBoundingClientRect();
      const n = store.getState().doc.nodes.find((it) => it.id === id);
      if (!box || !n) return null;
      const v = viewRef.current;
      return {
        x: box.left + n.x * v.scale + v.x,
        y: box.top + n.y * v.scale + v.y,
        w: n.w * v.scale,
        h: n.h * v.scale,
      };
    };
  }, [store, pageless]);

  // Scrolling is attached by hand because React's wheel listener is passive, and a pinch has
  // to be kept from zooming the whole window. The link graph's rules, so the two canvases in
  // the app answer the same hand the same way: two fingers pan, a pinch or ⌘-scroll zooms,
  // and a mouse wheel — which only ever scrolls in whole notches — zooms.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const zoomTo = (scaleOf: (now: number) => number, clientX: number, clientY: number) =>
      setView((v) => {
        const box = el.getBoundingClientRect();
        const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scaleOf(v.scale)));
        // Zoom about the pointer, so what is under it stays under it.
        const px = (clientX - box.left - v.x) / v.scale;
        const py = (clientY - box.top - v.y) / v.scale;
        return { scale: next, x: clientX - box.left - px * next, y: clientY - box.top - py * next };
      });
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pinch = e.ctrlKey || e.metaKey;
      const trackpad = e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY));
      if (!pinch && trackpad) {
        const { deltaX, deltaY } = e;
        setView((v) => ({ ...v, x: v.x - deltaX, y: v.y - deltaY }));
        return;
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const factor = Math.exp(-delta * (pinch ? 0.01 : 0.0022));
      zoomTo((now) => now * factor, e.clientX, e.clientY);
    };
    // WebKit — which is what the Mac app runs in — reports a trackpad pinch as gesture events
    // instead of a ctrl-wheel. The scale it gives is relative to where the pinch began.
    let pinchedFrom = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      pinchedFrom = viewRef.current.scale;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as GestureLike;
      zoomTo(() => pinchedFrom * g.scale, g.clientX, g.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, []);

  // Space is watched on the way down to the editor rather than inside it, because the editor
  // keeps its keys to itself — and it must not be taken from a field that is being typed in,
  // or from a button it is about to press.
  useEffect(() => {
    // A Whiteboard shares the window with whatever else is open — a note being written, soon
    // — so there Space is only the stage's while the keys are the Whiteboard's.
    const here = () =>
      !pageless ||
      svg.current?.closest("[data-diagram-panel]")?.contains(document.activeElement) === true;
    const free = (e: KeyboardEvent) =>
      e.key === " " && !isField(e.target) && !(e.target instanceof HTMLButtonElement) && here();
    const down = (e: KeyboardEvent) => {
      if (!free(e)) return;
      e.preventDefault();
      setPanning(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " ") setPanning(false);
    };
    const lost = () => setPanning(false);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", lost);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", lost);
    };
  }, [pageless]);

  // On a Whiteboard a card can land out of sight — the next idea under a long column, the
  // nearest card to the left of the view — and what was just made or chosen should be seen.
  // Only ever a pan, only as far as it takes, and never while something is being dragged.
  const soleId = only(selection, "node");
  const reveal = pageless ? (editing ?? soleId) : null;
  useEffect(() => {
    const el = svg.current;
    if (!reveal || !el || drag.current) return;
    const n = store.getState().doc.nodes.find((it) => it.id === reveal);
    const box = el.getBoundingClientRect();
    if (!n || !box.width) return;
    const margin = 24;
    // More room underneath: that is where whatever acts on the selection is shown.
    const under = 80;
    setView((v) => {
      const left = n.x * v.scale + v.x;
      const top = n.y * v.scale + v.y;
      const right = left + n.w * v.scale;
      const bottom = top + n.h * v.scale;
      // The leading edge wins when a card is bigger than the stage: its text starts there.
      const dx =
        left < margin ? margin - left : right > box.width - margin ? box.width - margin - right : 0;
      const dy =
        top < margin ? margin - top : bottom > box.height - under ? box.height - under - bottom : 0;
      return dx === 0 && dy === 0 ? v : { ...v, x: v.x + dx, y: v.y + dy };
    });
  }, [reveal, store]);

  // When the last label is finished nothing holds the caret, and keys typed at nothing reach
  // nobody. The note's editor is a dialog that takes focus back itself; here the stage does.
  useEffect(() => {
    if (!pageless || editing) return;
    const panel = svg.current?.closest<HTMLElement>("[data-diagram-panel]");
    const active = document.activeElement;
    if (panel && (!active || active === document.body)) panel.focus();
  }, [pageless, editing]);

  const at = (e: { clientX: number; clientY: number }): Point => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return {
      x: (e.clientX - box.left - view.x) / view.scale,
      y: (e.clientY - box.top - view.y) / view.scale,
    };
  };

  const nodeUnder = (p: Point): DiagramNode | null => {
    for (let i = doc.nodes.length - 1; i >= 0; i -= 1) {
      const n = doc.nodes[i];
      if (n && contains(n, p)) return n;
    }
    return null;
  };

  const edgeUnder = (p: Point, reach: number): DiagramEdge | null => {
    const slack = reach / view.scale;
    for (let i = doc.edges.length - 1; i >= 0; i -= 1) {
      const e = doc.edges[i];
      const a = doc.nodes.find((n) => n.id === e?.from);
      const b = doc.nodes.find((n) => n.id === e?.to);
      if (e && a && b && distanceToSegment(p, centre(a), centre(b)) <= slack) return e;
    }
    return null;
  };

  const groupUnder = (p: Point): DiagramGroup | null => {
    for (let i = doc.groups.length - 1; i >= 0; i -= 1) {
      const g = doc.groups[i];
      if (g && contains(g, p)) return g;
    }
    return null;
  };

  // Handles belong to one thing: with several selected there is nothing for them to mean.
  const soleNode = soleId;
  const soleGroup = only(selection, "group");
  const selectedNode = soleNode ? doc.nodes.find((n) => n.id === soleNode) : undefined;
  const selectedGroup = soleGroup ? doc.groups.find((g) => g.id === soleGroup) : undefined;
  const from = linking ? doc.nodes.find((n) => n.id === linking) : undefined;
  const editingNode = editing ? doc.nodes.find((n) => n.id === editing) : undefined;
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  // The page as the file will have it: grown to hold whatever has been put beyond its edge.
  const page = framed(doc);

  /** What a press at `p` on a handle starts, if it is on one. Handles beat shapes. */
  const pick = (p: Point): Drag | null => {
    const grab = (HANDLE + 4) / view.scale;
    if (selectedNode) {
      if (
        near(
          p,
          { x: selectedNode.x + selectedNode.w + 4, y: selectedNode.y + selectedNode.h + 4 },
          grab,
        )
      ) {
        return { mode: "resize", id: selectedNode.id, kind: "node" };
      }
      for (const h of handlesFor(selectedNode)) {
        if (near(p, h, grab)) return { mode: "link", from: selectedNode.id };
      }
    }
    if (
      selectedGroup &&
      near(p, { x: selectedGroup.x + selectedGroup.w, y: selectedGroup.y + selectedGroup.h }, grab)
    ) {
      return { mode: "resize", id: selectedGroup.id, kind: "group" };
    }
    return null;
  };

  const hold = (e: React.PointerEvent, started: Drag) => {
    drag.current = started;
    svg.current?.setPointerCapture(e.pointerId);
  };

  /** A press on a shape or a group: it is selected, and a drag from here moves the selection. */
  const press = (e: React.PointerEvent, p: Point, item: Selected) => {
    const s = store.getState();
    if (e.shiftKey) {
      s.select(toggle(s.selection, item));
      return;
    }
    const among = isSelected(s.selection, item);
    const moving = among ? s.selection : [item];
    if (!among) s.select(moving);
    hold(e, {
      mode: "move",
      from: { x: e.clientX, y: e.clientY },
      origin: p,
      base: s.doc,
      what: movable(s.doc, moving),
      taken: false,
      claim: null,
      // Pressing one of several and letting go again means "just this one".
      collapse: among && moving.length > 1 ? item : null,
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const s = store.getState();
    // The stage never takes focus by being pressed (see `onMouseDown`), so a field that was
    // being typed in is left by hand: that is what ends its edit.
    svg.current?.closest<HTMLElement>("[data-diagram-panel]")?.focus();
    if (s.editing) s.setEditing(null);
    if (s.confirming) s.keepEditing();
    const p = at(e);

    if (e.button === 1 || (e.button === 0 && panning)) {
      hold(e, { mode: "pan", x: e.clientX, y: e.clientY });
      return;
    }
    if (e.button !== 0) return;

    if (s.tool !== "select") {
      const last = placed.current;
      const again =
        last && e.timeStamp - last.t < 400 && near({ x: e.clientX, y: e.clientY }, last, 6);
      // The second press of a double-click would put a twin exactly on top of the first.
      if (again) return;
      placed.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      s.place(s.tool, snap(p.x), snap(p.y));
      return;
    }

    const handle = pick(p);
    if (handle) {
      if (handle.mode === "link") {
        s.setLinking(handle.from);
        setGhost(p);
      }
      hold(e, handle);
      return;
    }

    const node = nodeUnder(p);
    if (node) {
      press(e, p, { kind: "node", id: node.id });
      return;
    }

    const group = groupUnder(p);
    const edge = edgeUnder(p, group ? LINK_REACH_ON_GROUP : LINK_REACH);
    if (edge) {
      const item: Selected = { kind: "edge", id: edge.id };
      if (e.shiftKey) {
        s.select(toggle(s.selection, item));
        return;
      }
      s.select([item]);
      // A link cannot be dragged anywhere, so a drag that starts on one inside a group was
      // meant for the group: the click chooses the link, the drag takes the group instead.
      if (group) {
        const claim: Selected = { kind: "group", id: group.id };
        hold(e, {
          mode: "move",
          from: { x: e.clientX, y: e.clientY },
          origin: p,
          base: s.doc,
          what: movable(s.doc, [claim]),
          taken: false,
          claim,
          collapse: null,
        });
      }
      return;
    }

    if (group) {
      press(e, p, { kind: "group", id: group.id });
      return;
    }

    // The empty page: a drag from here draws a marquee, and Shift keeps what was selected.
    const add = e.shiftKey ? s.selection : [];
    if (!e.shiftKey) s.select([]);
    s.setLinking(null);
    hold(e, { mode: "marquee", origin: p, add });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const held = drag.current;
    if (!held) return;
    const p = at(e);
    const s = store.getState();

    if (held.mode === "pan") {
      // Worked out now, not inside the update: by the time React runs that, `held` has moved on.
      const dx = e.clientX - held.x;
      const dy = e.clientY - held.y;
      held.x = e.clientX;
      held.y = e.clientY;
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      return;
    }
    if (held.mode === "move") {
      if (!held.taken) {
        if (near({ x: e.clientX, y: e.clientY }, held.from, SLOP)) return;
        held.taken = true;
        if (held.claim) s.select([held.claim]);
      }
      // Measured from where the drag began, on the drawing as it was then, so everything
      // selected keeps its place relative to everything else — and moving a group moves what
      // is standing in it: the circle is the point of the circle.
      s.apply(
        translate(held.base, held.what, snap(p.x - held.origin.x), snap(p.y - held.origin.y)),
        "drag",
      );
      return;
    }
    if (held.mode === "resize") {
      const item =
        held.kind === "node"
          ? s.doc.nodes.find((n) => n.id === held.id)
          : s.doc.groups.find((g) => g.id === held.id);
      if (!item) return;
      const w = Math.max(MIN, snap(p.x - item.x));
      const h = Math.max(MIN, snap(p.y - item.y));
      if (w === item.w && h === item.h) return;
      if (held.kind === "node") s.patchNode(held.id, { w, h }, "drag");
      else s.patchGroup(held.id, { w, h }, "drag");
      return;
    }
    if (held.mode === "marquee") {
      const box = boxBetween(held.origin, p);
      setMarquee(box);
      s.select(union(held.add, within(s.doc, box)));
      return;
    }
    setGhost(p);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const held = drag.current;
    drag.current = null;
    setGhost(null);
    setMarquee(null);
    if (!held) return;
    const s = store.getState();
    if (held.mode === "link") {
      const p = at(e);
      const over = nodeUnder(p);
      s.setLinking(null);
      if (over && over.id !== held.from) s.link(held.from, over.id);
      else if (!over && s.linkToNowhere) {
        // Let go over nothing: on a Whiteboard that is how a linked idea is put somewhere. A
        // handle pressed and let go where it was is not a drag to anywhere.
        const origin = s.doc.nodes.find((n) => n.id === held.from);
        const clear = 12;
        const away =
          origin !== undefined &&
          !contains(
            {
              x: origin.x - clear,
              y: origin.y - clear,
              w: origin.w + clear * 2,
              h: origin.h + clear * 2,
            },
            p,
          );
        if (away) s.linkToNowhere(held.from, { x: snap(p.x), y: snap(p.y) });
      }
      return;
    }
    if (held.mode === "move" && !held.taken && held.collapse) s.select([held.collapse]);
    // The gesture is over: the whole drag is one step back, however many moves it took.
    if (held.mode === "move" || held.mode === "resize") s.commit();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const p = at(e);
    const s = store.getState();
    const node = nodeUnder(p);
    if (node) {
      s.select([{ kind: "node", id: node.id }]);
      // A Note's card says what the Note says: there is nothing of its own to retype here,
      // and the way to change it is to go to the Note.
      if (node.ref !== undefined) s.openNode?.(node.id);
      else s.setEditing(node.id);
      return;
    }
    if (s.tool !== "select") return;
    const group = groupUnder(p);
    const edge = edgeUnder(p, group ? LINK_REACH_ON_GROUP : LINK_REACH);
    if (edge) {
      s.select([{ kind: "edge", id: edge.id }]);
      focusInspectorText();
      return;
    }
    // A group's name is at its top; anywhere else inside it is somewhere to put a shape.
    if (group && p.y - group.y <= GROUP_NAME_BAND) {
      s.select([{ kind: "group", id: group.id }]);
      focusInspectorText();
      return;
    }
    s.place(s.lastKind, snap(p.x), snap(p.y));
  };

  const cursor = panning ? styles.panning : tool === "select" ? "" : styles.placing;
  const hairline = 1.5 / view.scale;

  return (
    <>
      <svg
        ref={svg}
        className={`${styles.canvas} ${cursor}`}
        data-testid={pageless ? "whiteboard-stage" : "diagram-stage"}
        aria-label={pageless ? "Whiteboard" : "Diagram"}
        // Pressing the stage must not move the caret out of a label that was just opened
        // there; `onPointerDown` hands focus to the editor itself instead.
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
      >
        <title>{pageless ? "Whiteboard" : "Diagram"}</title>
        {/* The stylesheet the exported file carries, plus the app's own ink and paper so the
            drawing follows Appearance while you are working on it. */}
        <style>{`${stylesheet()} svg{--ink:var(--aml-text);--paper:var(--aml-surface);--line:var(--aml-muted)}${pageless ? editorMarks() : ""}`}</style>
        <defs>
          {pageless ? (
            // The dots belong to the drawing's space, not the window's: they move and scale
            // with it, which is what makes a pan feel like moving over something.
            <pattern
              id="aml-whiteboard-grid"
              width={24}
              height={24}
              patternUnits="userSpaceOnUse"
              patternTransform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
            >
              <circle cx={1} cy={1} r={1} fill="var(--line)" fillOpacity={0.6} />
            </pattern>
          ) : (
            <pattern id="aml-diagram-grid" width={24} height={24} patternUnits="userSpaceOnUse">
              <circle cx={1} cy={1} r={1} fill="var(--line)" fillOpacity={0.6} />
            </pattern>
          )}
        </defs>
        {pageless ? <rect width="100%" height="100%" fill="url(#aml-whiteboard-grid)" /> : null}
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {pageless ? null : (
            <>
              <rect
                x={page.x}
                y={page.y}
                width={page.width}
                height={page.height}
                rx={8}
                fill="var(--paper)"
                stroke="var(--line)"
              />
              <rect
                x={page.x}
                y={page.y}
                width={page.width}
                height={page.height}
                rx={8}
                fill="url(#aml-diagram-grid)"
              />
            </>
          )}

          {/* While a label is being typed the drawn one stands aside, or there would be two. */}
          <DiagramBody
            diagram={
              editingNode
                ? {
                    ...doc,
                    nodes: doc.nodes.map((n) => (n === editingNode ? { ...n, text: "" } : n)),
                  }
                : doc
            }
            {...(board?.missing ? { missing: board.missing } : {})}
          />

          {selection.map((it) => {
            if (it.kind === "group") {
              const g = doc.groups.find((group) => group.id === it.id);
              return g ? (
                <rect
                  key={`group-${g.id}`}
                  x={g.x}
                  y={g.y}
                  width={g.w}
                  height={g.h}
                  fill="none"
                  stroke="var(--aml-primary)"
                  strokeWidth={hairline}
                  strokeDasharray="4 3"
                />
              ) : null;
            }
            if (it.kind === "edge") {
              const edge = doc.edges.find((e) => e.id === it.id);
              const a = edge ? byId.get(edge.from) : undefined;
              const b = edge ? byId.get(edge.to) : undefined;
              return edge && a && b ? (
                <path
                  key={`edge-${edge.id}`}
                  d={edgeGeometry(edge, a, b).path}
                  fill="none"
                  stroke="var(--aml-primary)"
                  strokeOpacity={0.35}
                  strokeWidth={7 / view.scale}
                  strokeLinecap="round"
                />
              ) : null;
            }
            const n = byId.get(it.id);
            return n ? (
              <rect
                key={`node-${n.id}`}
                x={n.x - 4}
                y={n.y - 4}
                width={n.w + 8}
                height={n.h + 8}
                rx={6}
                fill="none"
                stroke="var(--aml-primary)"
                strokeWidth={hairline}
              />
            ) : null;
          })}

          {selectedGroup ? (
            <circle
              cx={selectedGroup.x + selectedGroup.w}
              cy={selectedGroup.y + selectedGroup.h}
              r={HANDLE / view.scale}
              fill="var(--aml-primary)"
            />
          ) : null}

          {selectedNode && !editingNode ? (
            <>
              {handlesFor(selectedNode).map((h) => (
                <circle
                  key={`${h.x},${h.y}`}
                  cx={h.x}
                  cy={h.y}
                  r={HANDLE / view.scale}
                  fill="var(--aml-surface)"
                  stroke="var(--aml-primary)"
                  strokeWidth={hairline}
                />
              ))}
              <circle
                cx={selectedNode.x + selectedNode.w + 4}
                cy={selectedNode.y + selectedNode.h + 4}
                r={HANDLE / view.scale}
                fill="var(--aml-primary)"
              />
            </>
          ) : null}

          {from && ghost ? (
            <line
              x1={centre(from).x}
              y1={centre(from).y}
              x2={ghost.x}
              y2={ghost.y}
              stroke="var(--aml-primary)"
              strokeWidth={1.8 / view.scale}
              strokeDasharray="5 4"
            />
          ) : null}

          {marquee ? (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.w}
              height={marquee.h}
              fill="var(--aml-primary)"
              fillOpacity={0.08}
              stroke="var(--aml-primary)"
              strokeWidth={1 / view.scale}
            />
          ) : null}
        </g>
      </svg>
      {editingNode ? (
        <LabelEditor key={editingNode.id} node={editingNode} view={view} store={store} />
      ) : null}
    </>
  );
}
