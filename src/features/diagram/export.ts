import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DiagramBody } from "./DiagramBody";
import { toSvg } from "./format";
import { type Diagram, extent, framed } from "./model";
import { fitAll } from "./shapes";

/**
 * A diagram as a complete `.svg` file (WP-7.1).
 *
 * `renderToStaticMarkup` over the same components the editor mounts, so what is written to
 * the Folio is by construction the picture that was on screen. React is already a dependency;
 * this adds nothing.
 *
 * The page is grown to hold the drawing here rather than by whoever calls this, so there is
 * no way to write a file that cuts off part of what it carries.
 */
export function diagramToSvg(diagram: Diagram): string {
  const whole = framed(diagram);
  return toSvg(whole, renderToStaticMarkup(createElement(DiagramBody, { diagram: whole })));
}

/**
 * A Whiteboard as a complete `.svg` file (WP-7.7): the same drawing through the same
 * components, with no page of its own.
 *
 * Its bounds are whatever holds its content plus a margin, worked out here from the content
 * alone every time — never carried over from the last save — so saving a Whiteboard twice
 * writes the same bytes twice, and a file read back and written again is the file it was.
 */
export function whiteboardToSvg(whiteboard: Diagram): string {
  const fitted = fitAll(whiteboard);
  const whole: Diagram = { ...fitted, ...extent(fitted), board: true };
  return toSvg(whole, renderToStaticMarkup(createElement(DiagramBody, { diagram: whole })));
}
