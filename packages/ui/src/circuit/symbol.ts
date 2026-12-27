// A part's symbol as a small picture beside text, from the same data as on the page.
import type { PartDef } from '@anu/contract';
import { svg } from '../core/dom.ts';
import { symbolBox } from '../logic/scene.ts';

export function symbolPicture(def: PartDef): SVGElement {
  const b = symbolBox(def);
  const pad = 0.3;
  // At least five squares wide, so all symbols in the list have the same line width.
  const [w, h] = [Math.max(5, b.right - b.left + 2 * pad), Math.max(4, b.bottom - b.top + 2 * pad)];
  const box = [(b.left + b.right - w) / 2, (b.top + b.bottom - h) / 2, w, h].join(' ');
  const strokes = def.symbol.map((shape) => {
    if ('text' in shape) {
      const text = svg('text', { x: shape.at[0], y: shape.at[1], 'font-size': shape.size ?? 0.7, class: 'symbol-text' });
      text.textContent = shape.text;
      return text;
    }
    if ('circle' in shape) return svg('circle', { cx: shape.circle[0], cy: shape.circle[1], r: shape.circle[2], class: shape.fill ? 'full' : null });
    if ('arc' in shape) {
      const [x, y, r, from, to] = shape.arc;
      const at = (degrees: number): string => `${x + r * Math.cos((degrees * Math.PI) / 180)} ${y + r * Math.sin((degrees * Math.PI) / 180)}`;
      const sweep = (((to - from) % 360) + 360) % 360;
      return svg('path', { d: `M${at(from)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(to)}` });
    }
    const points = [];
    for (let i = 0; i + 1 < shape.line.length; i += 2) points.push(`${shape.line[i]},${shape.line[i + 1]}`);
    return svg(shape.closed ? 'polygon' : 'polyline', { points: points.join(' '), class: shape.fill ? 'full' : null });
  });
  return svg('svg', { viewBox: box, class: 'symbol', 'aria-hidden': 'true' }, ...strokes);
}
