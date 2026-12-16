/**
 * The drawing itself (WP-7.1) — one renderer, used twice.
 *
 * The editor mounts these components and the exported `.svg` is the very same tree run
 * through `renderToStaticMarkup`. That is deliberate: a separate export path is a second
 * implementation of the same picture, and the two would eventually disagree about something
 * small and nobody would notice until a compiled book looked wrong.
 *
 * SVG rather than canvas because a diagram is tens of shapes, not the thousand the link graph
 * paints — and because SVG is what has to come out at the end anyway.
 */

import type { Diagram, DiagramEdge, DiagramGroup, DiagramNode } from "./model";
import { centre } from "./model";
import {
  CARD_TEXT,
  cardLayout,
  EDGE_TEXT,
  edgeGeometry,
  GROUP_TEXT,
  IDEA_TEXT,
  ideaLines,
  innerOutlineOf,
  isBare,
  isPill,
  LINE_HEIGHT,
  outlineOf,
  PILL,
  TEXT_SIZE,
  wrapText,
} from "./shapes";

/** Lines with keys of their own, so the list is not keyed by its index. */
function keyed(lines: string[]): { id: string; text: string }[] {
  return lines.map((line, i) => ({ id: `${i}-${line}`, text: line }));
}

function linesOf(text: string, width: number, size = TEXT_SIZE): { id: string; text: string }[] {
  return keyed(wrapText(text, width, size));
}

interface TextProps {
  text: string;
  cx: number;
  cy: number;
  width: number;
  size?: number;
  weight?: number;
  fill?: string;
}

function Label({ text, cx, cy, width, size = TEXT_SIZE, weight = 510, fill }: TextProps) {
  if (!text.trim()) return null;
  const lines = linesOf(text, width, size);
  const height = size === TEXT_SIZE ? LINE_HEIGHT : size + 3;
  const top = cy - ((lines.length - 1) * height) / 2;
  return (
    <text
      x={cx}
      y={top}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={size}
      fontWeight={weight}
      fill={fill ?? "var(--ink)"}
    >
      {lines.map((line, i) => (
        <tspan key={line.id} x={cx} dy={i === 0 ? 0 : height}>
          {line.text}
        </tspan>
      ))}
    </text>
  );
}

/** Lines set from the left, each centred on its own line: an idea's text and a card's. */
function Lines({
  lines,
  x,
  top,
  line,
  size,
  weight = 400,
  opacity,
}: {
  lines: string[];
  x: number;
  /** The top of the first line. */
  top: number;
  line: number;
  size: number;
  weight?: number;
  opacity?: number;
}) {
  if (!lines.some((l) => l.trim())) return null;
  return (
    <text
      x={x}
      y={top + line / 2}
      dominantBaseline="central"
      fontSize={size}
      fontWeight={weight}
      fill="var(--ink)"
      fillOpacity={opacity}
    >
      {keyed(lines).map((it, i) => (
        <tspan key={it.id} x={x} dy={i === 0 ? 0 : line}>
          {it.text}
        </tspan>
      ))}
    </text>
  );
}

/**
 * A frame (WP-7.7): what a Whiteboard calls a rectangular grouping, and how it draws one — a
 * quiet tinted region with its name in the corner rather than a dashed outline round a cell.
 */
function FramePiece({ group }: { group: DiagramGroup }) {
  return (
    <g className={`t-${group.tone}`}>
      <rect
        x={group.x}
        y={group.y}
        width={group.w}
        height={group.h}
        rx={16}
        fill="var(--c)"
        fillOpacity={0.05}
      />
      {group.text.trim() ? (
        <text
          x={group.x + 14}
          y={group.y + 17}
          dominantBaseline="central"
          fontSize={GROUP_TEXT}
          fontWeight={680}
          fill="var(--c)"
          fillOpacity={0.62}
        >
          {group.text}
        </text>
      ) : null}
    </g>
  );
}

export function GroupPiece({ group, board }: { group: DiagramGroup; board?: boolean }) {
  if (board && group.shape === "rect") return <FramePiece group={group} />;
  const c = centre(group);
  const common = {
    className: `t-${group.tone}`,
    fill: "var(--c)",
    fillOpacity: 0.06,
    stroke: "var(--c)",
    strokeOpacity: 0.5,
    strokeWidth: 1.4,
    strokeDasharray: "6 5",
  };
  return (
    <g>
      {group.shape === "circle" ? (
        <ellipse cx={c.x} cy={c.y} rx={group.w / 2} ry={group.h / 2} {...common} />
      ) : (
        <rect x={group.x} y={group.y} width={group.w} height={group.h} rx={18} {...common} />
      )}
      <g className={`t-${group.tone}`}>
        <Label
          text={group.text}
          cx={c.x}
          cy={group.y + 16}
          width={group.w - 24}
          size={GROUP_TEXT}
          weight={590}
          fill="var(--c)"
        />
      </g>
    </g>
  );
}

export function EdgePiece({
  edge,
  from,
  to,
}: {
  edge: DiagramEdge;
  from: DiagramNode;
  to: DiagramNode;
}) {
  const g = edgeGeometry(edge, from, to);
  const stroke = "var(--c)";
  return (
    <g className={`t-${edge.tone}`}>
      <path
        d={g.path}
        fill="none"
        stroke={stroke}
        strokeWidth={g.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={g.dashed ? "7 5" : undefined}
      />
      {g.twin ? (
        <path d={g.twin} fill="none" stroke={stroke} strokeWidth={g.width} strokeLinecap="round" />
      ) : null}
      {g.cut ? <path d={g.cut} fill="none" stroke={stroke} strokeWidth={1.8} /> : null}
      {g.heads.map((head) => (
        <path
          key={head.d}
          d={head.d}
          fill={head.filled ? stroke : "none"}
          stroke={stroke}
          strokeWidth={head.filled ? 0 : 2.2}
          strokeLinecap="round"
        />
      ))}
      {edge.label.trim() ? (
        <>
          <rect
            x={g.mid.x - (edge.label.length * EDGE_TEXT * 0.55) / 2 - 4}
            y={g.mid.y - EDGE_TEXT / 2 - 3}
            width={edge.label.length * EDGE_TEXT * 0.55 + 8}
            height={EDGE_TEXT + 6}
            rx={4}
            fill="var(--paper)"
          />
          <text
            x={g.mid.x}
            y={g.mid.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={EDGE_TEXT}
            fontWeight={590}
            fill={stroke}
          >
            {edge.label}
          </text>
        </>
      ) : null}
    </g>
  );
}

/** An idea (WP-7.7): words on one of the marks, set from the top-left like a card of text. */
function IdeaPiece({ node }: { node: DiagramNode }) {
  return (
    <g className={`m-${node.tone}`}>
      <path
        d={outlineOf(node)}
        fill="var(--m)"
        stroke={node.tone === "neutral" ? "var(--line)" : undefined}
      />
      <Lines
        lines={ideaLines(node)}
        x={node.x + IDEA_TEXT.padX}
        top={node.y + IDEA_TEXT.padY}
        line={IDEA_TEXT.line}
        size={IDEA_TEXT.size}
      />
    </g>
  );
}

/** The badge a Note's card wears while the Note it stands for cannot be found. */
function MissingMark({ node }: { node: DiagramNode }) {
  const w = 52;
  return (
    <g data-missing={node.id}>
      <rect
        x={node.x + node.w - w - 8}
        y={node.y - 8}
        width={w}
        height={16}
        rx={8}
        fill="var(--paper)"
        stroke="var(--line)"
      />
      <text
        x={node.x + node.w - w / 2 - 8}
        y={node.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={10}
        fontWeight={590}
        fill="var(--ink)"
        fillOpacity={0.7}
      >
        Missing
      </text>
    </g>
  );
}

/**
 * A Note's card (WP-7.7). A document shows its status as a dot, then its title, synopsis and
 * status in words; a story-bible Note is a pill with its Type's icon. What is drawn is what
 * the node carries — the store keeps that in step with the Note while AML is open — so the
 * saved file shows the same thing with no AML to ask.
 */
function NoteCardPiece({ node, missing }: { node: DiagramNode; missing: boolean }) {
  const outline = (
    <path
      d={outlineOf(node)}
      fill="var(--paper)"
      stroke="var(--line)"
      strokeDasharray={missing ? "4 3" : undefined}
    />
  );
  if (isPill(node)) {
    const cy = node.y + node.h / 2;
    const bx = node.x + PILL.pad + PILL.badge / 2;
    const tx = node.x + PILL.pad + PILL.badge + PILL.gap;
    const meta = (node.meta ?? "").trim();
    return (
      <g className={`t-${node.tone}`}>
        {outline}
        <circle cx={bx} cy={cy} r={PILL.badge / 2} fill="var(--c)" fillOpacity={0.16} />
        <text
          x={bx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={node.icon ? 14 : CARD_TEXT.title.size}
          fontWeight={590}
          fill="var(--c)"
        >
          {node.icon || node.text.trim().slice(0, 1).toUpperCase()}
        </text>
        <text
          x={tx}
          y={meta ? cy - 7 : cy}
          dominantBaseline="central"
          fontSize={CARD_TEXT.title.size}
          fontWeight={590}
          fill="var(--ink)"
        >
          {node.text}
        </text>
        {meta ? (
          <text
            x={tx}
            y={cy + 9}
            dominantBaseline="central"
            fontSize={CARD_TEXT.meta.size}
            fill="var(--ink)"
            fillOpacity={0.6}
          >
            {meta}
          </text>
        ) : null}
        {missing ? <MissingMark node={node} /> : null}
      </g>
    );
  }
  const layout = cardLayout(node);
  const left = node.x + CARD_TEXT.padX;
  const plain = node.tone === "neutral";
  return (
    <g className={`t-${node.tone}`}>
      {outline}
      <circle
        cx={left + 4}
        cy={node.y + CARD_TEXT.padY + CARD_TEXT.title.line / 2}
        r={4}
        fill={plain ? "none" : "var(--c)"}
        stroke={plain ? "var(--line)" : undefined}
      />
      <Lines
        lines={layout.title}
        x={left + CARD_TEXT.dot}
        top={node.y + CARD_TEXT.padY}
        line={CARD_TEXT.title.line}
        size={CARD_TEXT.title.size}
        weight={590}
      />
      <Lines
        lines={layout.sub}
        x={left}
        top={node.y + layout.subTop}
        line={CARD_TEXT.sub.line}
        size={CARD_TEXT.sub.size}
        opacity={0.72}
      />
      <Lines
        lines={layout.meta ? [layout.meta] : []}
        x={left}
        top={node.y + layout.metaTop}
        line={CARD_TEXT.meta.line}
        size={CARD_TEXT.meta.size}
        opacity={0.6}
      />
      {missing ? <MissingMark node={node} /> : null}
    </g>
  );
}

export function NodePiece({ node, missing = false }: { node: DiagramNode; missing?: boolean }) {
  if (node.ref !== undefined) return <NoteCardPiece node={node} missing={missing} />;
  if (node.kind === "idea") return <IdeaPiece node={node} />;
  const c = centre(node);
  const inner = innerOutlineOf(node);
  const bare = isBare(node.kind);
  return (
    <g className={`t-${node.tone}`}>
      {bare ? null : (
        <path
          d={outlineOf(node)}
          fill="var(--c)"
          fillOpacity={0.12}
          stroke="var(--c)"
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      )}
      {inner ? (
        <path d={inner} fill="none" stroke="var(--c)" strokeWidth={1.4} strokeLinejoin="round" />
      ) : null}
      <Label
        text={node.text}
        cx={c.x}
        cy={c.y}
        width={node.w - (node.kind === "event" ? 40 : 18)}
        weight={bare ? 400 : 510}
      />
    </g>
  );
}

/**
 * Groups behind, then edges, then nodes: a line always passes under the boxes it joins, and
 * a group never covers what is standing inside it.
 *
 * `missing` is the editor's alone — the Note cards whose Note cannot be found just now. The
 * exported file is never given it: a card that is missing today is not missing in the picture.
 */
export function DiagramBody({
  diagram,
  missing,
}: {
  diagram: Diagram;
  missing?: ReadonlySet<string>;
}) {
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  return (
    <>
      {diagram.groups.map((g) => (
        <GroupPiece key={g.id} group={g} board={diagram.board === true} />
      ))}
      {diagram.edges.map((e) => {
        const from = byId.get(e.from);
        const to = byId.get(e.to);
        if (!from || !to) return null;
        return <EdgePiece key={e.id} edge={e} from={from} to={to} />;
      })}
      {diagram.nodes.map((n) => (
        <NodePiece key={n.id} node={n} missing={missing?.has(n.id) ?? false} />
      ))}
    </>
  );
}
