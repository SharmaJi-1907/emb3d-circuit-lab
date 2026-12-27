// A small schematic of an example, drawn from the example itself: the same parts, places and wires that Open puts on the page.
import type { Point } from '@anu/contract';
import { Doc, newProject, place, type DefOf } from '@anu/document';
import { buildExample, type Example } from '../app/examples.ts';
import { svg } from '../core/dom.ts';
import { sceneOf } from '../logic/scene.ts';
import { joinBoxes, type Box } from '../logic/view.ts';

/** Squares of air round the drawing. */
const MARGIN = 1;
/** The room a card gives its picture, in pixels (learn.css), and the smallest letters anybody can still read there. */
const ROOM = { width: 228, height: 112 };
const SMALLEST_LETTERS = 5.5;

export interface Picture {
  readonly box: Box;
  /** Strokes of the symbols, as SVG path data in squares of the page. */
  readonly strokes: readonly string[];
  /** Filled shapes of the symbols. */
  readonly fills: readonly string[];
  readonly texts: readonly { readonly at: Point; readonly text: string; readonly size: number }[];
  readonly wires: readonly (readonly Point[])[];
  /** Where three or more ends meet. */
  readonly joints: readonly Point[];
}

const n = (value: number): string => String(Math.round(value * 100) / 100);
const xy = (p: Point): string => `${n(p.x)} ${n(p.y)}`;

/** The geometry of the picture. No DOM, so that it can be tested. */
export function pictureOf(example: Example, defOf: DefOf): Picture {
  const doc = new Doc(newProject(), defOf);
  doc.run('Example', buildExample(example));
  const scene = sceneOf(doc.circuit, defOf);
  const [strokes, fills]: [string[], string[]] = [[], []];
  const texts: { at: Point; text: string; size: number }[] = [];
  for (const { part, def } of scene.parts) {
    const at = (x: number, y: number): Point => place(part, { x, y });
    for (const shape of def?.symbol ?? []) {
      if ('text' in shape) texts.push({ at: at(shape.at[0], shape.at[1]), text: shape.text, size: shape.size ?? 0.7 });
      else if ('circle' in shape) {
        const [x, y, r] = shape.circle;
        const c = at(x, y);
        (shape.fill ? fills : strokes).push(`M${n(c.x - r)} ${n(c.y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`);
      } else if ('arc' in shape) {
        const [x, y, r, from, to] = shape.arc;
        const on = (degrees: number): Point => at(x + r * Math.cos((degrees * Math.PI) / 180), y + r * Math.sin((degrees * Math.PI) / 180));
        const sweep = (((to - from) % 360) + 360) % 360;
        // A mirrored arc runs the other way round.
        strokes.push(`M${xy(on(from))}A${n(r)} ${n(r)} 0 ${sweep > 180 ? 1 : 0} ${part.mirror ? 0 : 1} ${xy(on(to))}`);
      } else {
        const points: string[] = [];
        for (let i = 0; i + 1 < shape.line.length; i += 2) points.push(xy(at(shape.line[i]!, shape.line[i + 1]!)));
        (shape.fill ? fills : strokes).push(`M${points.join('L')}${shape.closed || shape.fill ? 'Z' : ''}`);
      }
    }
  }
  const wires = scene.wires.map((w) => w.path);
  const ends = new Map<string, { at: Point; count: number }>();
  for (const path of wires) {
    for (const at of path.length ? [path[0]!, path.at(-1)!] : []) {
      const known = ends.get(xy(at));
      if (known) known.count++;
      else ends.set(xy(at), { at, count: 1 });
    }
  }
  const all = joinBoxes([...scene.parts.map((p) => p.box), ...wires.flat().map((p) => ({ left: p.x, top: p.y, right: p.x, bottom: p.y }))]) ?? { left: 0, top: 0, right: 0, bottom: 0 };
  return {
    box: { left: all.left - MARGIN, top: all.top - MARGIN, right: all.right + MARGIN, bottom: all.bottom + MARGIN },
    strokes,
    fills,
    texts,
    wires,
    // Two wires that end on the same pin make three ends with the pin itself.
    joints: [...ends.values()].filter((e) => e.count > 1).map((e) => e.at),
  };
}

export function examplePicture(example: Example, defOf: DefOf): SVGElement {
  const p = pictureOf(example, defOf);
  const { left, top, right, bottom } = p.box;
  const label = (t: Picture['texts'][number]): SVGElement => {
    const el = svg('text', { x: n(t.at.x), y: n(t.at.y), 'font-size': t.size, class: 'picture-text' });
    el.textContent = t.text;
    return el;
  };
  // The pin names of a large chip would be specks in a small picture: they are left out, the shapes stay.
  const scale = Math.min(ROOM.width / (right - left), ROOM.height / (bottom - top));
  return svg(
    'svg',
    { viewBox: [left, top, right - left, bottom - top].map(n).join(' '), class: 'example-picture', 'aria-hidden': 'true', focusable: 'false' },
    ...[
      ['picture-wires', p.wires.map((path) => (path.length ? `M${path.map(xy).join('L')}` : '')).join('')],
      ['picture-parts', p.strokes.join('')],
      ['picture-parts full', p.fills.join('')],
    ].flatMap(([name, d]) => (d ? [svg('path', { class: name, d })] : [])),
    ...p.joints.map((at) => svg('circle', { class: 'picture-joint', cx: n(at.x), cy: n(at.y), r: 0.22 })),
    ...p.texts.filter((t) => t.size * scale >= SMALLEST_LETTERS).map(label),
  );
}
