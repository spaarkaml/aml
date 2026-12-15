import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DiagramBody } from "./DiagramBody";
import { toSvg } from "./format";
import { type Diagram, framed } from "./model";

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
