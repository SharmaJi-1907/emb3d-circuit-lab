// The board drawn flat from above, for a computer that cannot draw 3D. It is made from the same data and the same rules
// as the 3D model, and it shows the same marks.
import type { BoardDef } from '@anu/contract';
import { svg } from '../core/dom.ts';
import type { BoardLight } from './model.ts';
import { boundsOf, footprint, labelSpots, lookOf, MIN_ROOM, outlineOf, pinShapes, type Target } from './shape.ts';
import type { View3dEvents } from './view3d.ts';

export interface FlatView {
  readonly el: SVGElement;
  show(board: BoardDef, colour: string): void;
  mark(pin: string | null): void;
  point(pin: string | null): void;
  lights(level: (light: BoardLight) => number): void;
}

/** A light counts as on above this brightness. */
const LIT = 0.3;

export function makeFlat(events: View3dEvents): FlatView {
  const el = svg('svg', { class: 'board-flat', 'aria-hidden': 'true', focusable: 'false' });
  let board: BoardDef | null = null;
  let lights: { light: BoardLight; el: SVGElement }[] = [];
  const rings = { mark: svg('circle', { class: 'flat-mark', r: 1.9 }), point: svg('circle', { class: 'flat-point', r: 1.6 }) };

  const targetOf = (e: Event): Target | null => {
    const hit = e.target instanceof Element ? e.target.closest('[data-pin], [data-solid]') : null;
    if (!hit || !board) return null;
    const box = { min: [0, 0, 0], max: [0, 0, 0] } as const;
    const pin = hit.getAttribute('data-pin');
    return pin !== null ? { box, pin } : { box, solid: Number(hit.getAttribute('data-solid')) };
  };
  el.addEventListener('pointermove', (e) => events.over(targetOf(e), e.clientX, e.clientY));
  el.addEventListener('pointerleave', () => events.over(null, 0, 0));
  el.addEventListener('click', (e) => {
    const pin = targetOf(e)?.pin;
    if (pin !== undefined) events.pick(pin);
  });

  const ring = (which: 'mark' | 'point', pin: string | null): void => {
    const at = board?.pins.find((p) => p.id === pin);
    const circle = rings[which];
    if (at) {
      circle.setAttribute('cx', String(at.x));
      circle.setAttribute('cy', String(at.y));
    }
    circle.toggleAttribute('hidden', !at);
  };

  return {
    el,
    show(next, colour) {
      board = next;
      const shapes = pinShapes(next);
      const { min, max } = boundsOf(next, shapes);
      const [w, d] = next.size;
      // The world has the board's middle at its middle: back to the board's own lengths, with a margin.
      const [left, top, right, bottom] = [min[0] + w / 2 - 3, min[2] + d / 2 - 3, max[0] + w / 2 + 3, max[2] + d / 2 + 3];
      el.setAttribute('viewBox', `${left} ${top} ${right - left} ${bottom - top}`);
      el.setAttribute('data-colour', colour);
      const outline = `M${outlineOf(next).map(([x, y]) => `${x} ${y}`).join('L')}Z`;
      const holes = next.holes.map((h) => `M${h.x - h.d / 2} ${h.y}a${h.d / 2} ${h.d / 2} 0 1 0 ${h.d} 0a${h.d / 2} ${h.d / 2} 0 1 0 ${-h.d} 0Z`).join('');
      lights = [];
      const solids = next.solids.map((solid, index) => {
        const [l, t, r, b] = footprint(solid);
        const look = lookOf(next, index);
        const attributes = { class: `flat-solid flat-${solid.material}${(solid.z ?? 0) < 0 ? ' flat-under' : ''}`, 'data-solid': index, 'data-look': look };
        const shape =
          'round' in solid
            ? svg('circle', { ...attributes, cx: solid.at[0], cy: solid.at[1], r: solid.round / 2 })
            : svg('rect', {
                ...attributes,
                x: solid.at[0] - solid.box[0] / 2,
                y: solid.at[1] - solid.box[1] / 2,
                width: solid.box[0],
                height: solid.box[1],
                transform: solid.angle ? `rotate(${solid.angle} ${solid.at[0]} ${solid.at[1]})` : null,
              });
        if (solid.light) lights.push({ light: { solid: index, from: solid.light.from, level: 0 }, el: shape });
        if (solid.light) shape.setAttribute('data-light', solid.light.colour);
        // The text runs along the longer side of its part, turned with it, and is pressed together when it is too long.
        const [wide, deep] = 'box' in solid ? solid.box : [0, 0];
        const [middle, turn, room] = [`${(l + r) / 2} ${(t + b) / 2}`, (solid.angle ?? 0) - (deep > wide * 1.2 ? 90 : 0), Math.max(wide, deep) * 0.86];
        const words =
          solid.text && 'box' in solid && (solid.z ?? 0) >= 0
            ? svg('text', { class: 'flat-text', x: (l + r) / 2, y: (t + b) / 2, transform: turn ? `rotate(${turn} ${middle})` : null, textLength: solid.text.length * 0.95 > room ? room : null, lengthAdjust: 'spacingAndGlyphs' })
            : null;
        if (words) words.textContent = solid.text ?? '';
        return [shape, ...(words ? [words] : [])];
      });
      // Parts under the board first, so that the board lies over them.
      const below = solids.filter((_, i) => (next.solids[i]!.z ?? 0) < 0).flat();
      const above = solids.filter((_, i) => (next.solids[i]!.z ?? 0) >= 0).flat();
      const pins = shapes.map(({ pin, style }) => svg('circle', { class: `flat-pin flat-${style}`, 'data-pin': pin.id, cx: pin.x, cy: pin.y, r: 0.95 }));
      const names = labelSpots(next, shapes)
        .filter((spot) => spot.room >= MIN_ROOM)
        .map((spot) => {
          const upright = spot.runs === 'down' || spot.runs === 'up';
          const text = svg('text', {
            class: `flat-name${spot.runs === 'left' || spot.runs === 'up' ? ' flat-end' : ''}`,
            x: spot.x,
            y: spot.y,
            textLength: spot.text.length * 0.95 > spot.room ? spot.room : null,
            lengthAdjust: 'spacingAndGlyphs',
            transform: upright ? `rotate(90 ${spot.x} ${spot.y})` : null,
          });
          text.textContent = spot.text;
          return text;
        });
      el.replaceChildren(...below, svg('path', { class: 'flat-outline', d: outline + holes, 'fill-rule': 'evenodd' }), ...above, ...names, ...pins, rings.point, rings.mark);
      ring('mark', null);
      ring('point', null);
    },
    mark: (pin) => ring('mark', pin),
    point: (pin) => ring('point', pin),
    lights(level) {
      for (const { light, el: shape } of lights) {
        light.level = level(light);
        shape.toggleAttribute('data-lit', light.level > LIT);
      }
    },
  };
}
