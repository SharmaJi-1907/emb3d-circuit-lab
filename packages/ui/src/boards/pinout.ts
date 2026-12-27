// The pinout of a part, drawn flat from above: its case, its legs where they really are, and the name of each.
import type { PartDef } from '@anu/contract';
import { svg } from '../core/dom.ts';
import type { ItemPin } from './items.ts';
import type { Vec3 } from './orbit.ts';
import { PITCH, waysOut } from './shape.ts';

/** The drawing's own unit: this many for one hole of a breadboard. */
const STEP = 26;
const HIGH = 19;
const LETTER = 7.4;
const LEG = 16;
const SMALLEST = 320;

export interface PinoutLeg {
  readonly pin: ItemPin;
  readonly x: number;
  readonly y: number;
  /** Which way its name goes. */
  readonly out: 'left' | 'right' | 'up' | 'down';
}
export interface Pinout {
  readonly body: { readonly x: number; readonly y: number; readonly wide: number; readonly high: number; readonly round: boolean };
  readonly notch: boolean;
  readonly legs: readonly PinoutLeg[];
}

/** Null for a part without legs. A chip has its notch at the top and pin 1 at the upper left, as in its data sheet. */
export function pinoutOf(def: PartDef, pins: readonly ItemPin[]): Pinout | null {
  const { body } = def;
  if (!body?.legs.length) return null;
  const chip = body.shape === 'dip';
  // A chip is turned a quarter clockwise: its near row, with pin 1, comes to the left.
  const places = body.legs.map((leg): Vec3 => (chip ? [leg.row, 0, leg.col] : [leg.col, 0, -leg.row]));
  const middle = (axis: 0 | 2): number => (Math.min(...places.map((p) => p[axis])) + Math.max(...places.map((p) => p[axis]))) / 2;
  const [mx, mz] = [middle(0), middle(2)];
  const ways = waysOut(places.map(([x, , z]): Vec3 => [(x - mx) * PITCH, 0, (z - mz) * PITCH]), [0, 0, 0]);
  const legs = body.legs.flatMap((leg, i): PinoutLeg[] => {
    const pin = pins.find((p) => p.id === leg.pin);
    const [place, way] = [places[i], ways[i]];
    if (!pin || !place || !way) return [];
    return [{ pin, x: (place[0] - mx) * STEP, y: (place[2] - mz) * STEP, out: way[0] < 0 ? 'left' : way[0] > 0 ? 'right' : way[2] < 0 ? 'up' : 'down' }];
  });
  const [long, across] = body.size.map((mm) => (mm / PITCH) * STEP) as [number, number, number];
  const [wide, high] = chip ? [across, long] : [long, across];
  // Legs in one row under a case stand in the middle of it. Then the case is drawn behind them, so that both can be seen.
  const single = legs.every((l) => l.out === 'down');
  const y = single ? -high / 2 - STEP * 0.3 : 0;
  return { body: { x: 0, y, wide, high, round: /^(led|led-rgb|to92|radial-|buzzer|speaker|photoresistor)/.test(body.shape) && !single }, notch: chip, legs };
}

const nameWidth = (pin: ItemPin): number => pin.name.length * LETTER + 14;

/** The drawing, and the box it needs: left, top, width, height. */
export function drawPinout(def: PartDef, pins: readonly ItemPin[]): { readonly parts: SVGElement[]; readonly box: readonly [number, number, number, number] } | null {
  const layout = pinoutOf(def, pins);
  if (!layout) return null;
  const { body, legs, notch } = layout;
  const [left, top] = [body.x - body.wide / 2, body.y - body.high / 2];
  let [l, t, r, b] = [left, top, left + body.wide, top + body.high];
  const words = (text: string, attributes: Readonly<Record<string, string | number | null>>): SVGElement => {
    const el = svg('text', attributes);
    el.textContent = text;
    return el;
  };
  const drawn = legs.map(({ pin, x, y, out }) => {
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[out] as [number, number];
    // From the edge of the case, through the hole it stands in, and a little further.
    const [sx, sy] = [dx ? body.x + (dx * body.wide) / 2 : x, dy ? body.y + (dy * body.high) / 2 : y];
    const [ex, ey] = [dx ? dx * (Math.max(Math.abs(x), body.wide / 2) + LEG) : x, dy ? dy * Math.max(dy * y, dy * sy) + dy * LEG : y];
    const wide = nameWidth(pin);
    // The name is written along its leg: level at the sides, upright above and below.
    const angle = dy ? 90 * dy : 0;
    const [cx, cy] = [ex + dx * (wide / 2), ey + dy * (wide / 2)];
    const turn = angle ? `rotate(${angle} ${cx} ${cy})` : null;
    [l, r] = [Math.min(l, dx ? ex + dx * wide : cx - HIGH / 2), Math.max(r, dx ? ex + dx * wide : cx + HIGH / 2)];
    [t, b] = [Math.min(t, dy ? ey + dy * wide : cy - HIGH / 2), Math.max(b, dy ? ey + dy * wide : cy + HIGH / 2)];
    return svg(
      'g',
      { class: 'pinout-pin', 'data-pin': pin.id, 'data-kind': pin.kind },
      svg('path', { class: 'pinout-leg', d: `M${sx} ${sy}L${ex} ${ey}` }),
      ...(pin.number === undefined ? [] : [words(String(pin.number), { class: 'pinout-number', x: sx - dx * 11, y: sy - dy * 11 })]),
      svg('rect', { class: 'pinout-name', x: cx - wide / 2, y: cy - HIGH / 2, width: wide, height: HIGH, rx: 4, transform: turn }),
      words(pin.name, { class: 'pinout-word', x: cx, y: cy, transform: turn }),
    );
  });
  const [wide, high] = [Math.max(SMALLEST, r - l + 24), Math.max(SMALLEST, b - t + 24)];
  const marking = def.body?.marking ?? def.name;
  const long = marking.length * LETTER;
  const upright = long > body.wide - 40 && body.high > body.wide;
  const room = (upright ? body.high : body.wide) * 0.72;
  const label = words(marking, { class: 'pinout-marking', x: body.x, y: body.y, transform: upright ? `rotate(90 ${body.x} ${body.y})` : null, textLength: long > room ? room : null, lengthAdjust: 'spacingAndGlyphs' });
  return {
    parts: [
      svg('rect', { class: 'pinout-body', x: left, y: top, width: body.wide, height: body.high, rx: body.round ? Math.min(body.wide, body.high) / 2 : 5 }),
      ...(notch ? [svg('path', { class: 'pinout-notch', d: `M${body.x - 9} ${top}a9 9 0 0 0 18 0Z` })] : []),
      ...(room > 24 ? [label] : []),
      ...drawn,
    ],
    // Never larger than about twice its natural size: three legs would fill the screen.
    box: [(l + r - wide) / 2, (t + b - high) / 2, wide, high],
  };
}
