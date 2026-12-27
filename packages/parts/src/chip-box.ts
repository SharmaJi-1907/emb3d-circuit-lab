// Chips are drawn as the real package from above: pin 1 at the top left, then down, and up again on the right.
import type { PartDef, PinDef, Shape } from '@anu/contract';
import { label } from './symbol-text.ts';

/** `low`: it works when it is low, drawn as a small circle. `clock`: only a change counts, drawn as a small triangle. */
export type Mark = 'low' | 'clock' | 'low-clock';
export type ChipPin = readonly [id: string, short: string, name: string, role: NonNullable<PinDef['role']>, about: string, mark?: Mark];
/** What each gate of a chip does. Its sign is drawn in the middle of the box. */
export type Gate = 'and' | 'nand' | 'or' | 'nor' | 'xor' | 'not' | 'schmitt' | 'buffer';

const TEXT = 0.7;
const RING = 0.17;
/** The size of a gate's sign, so that it fits between the names of the pins. */
const SIGN = 0.8;

const BODIES: Readonly<Record<'and' | 'or' | 'not', readonly Shape[]>> = {
  and: [{ line: [0, -0.5, -0.5, -0.5, -0.5, 0.5, 0, 0.5] }, { arc: [0, 0, 0.5, -90, 90] }],
  or: [{ line: [-0.55, -0.5, -0.15, -0.5, 0.2, -0.35, 0.5, 0, 0.2, 0.35, -0.15, 0.5, -0.55, 0.5] }, { arc: [-0.95, 0, 0.64, -51, 51] }],
  not: [{ line: [-0.45, -0.5, 0.45, 0, -0.45, 0.5], closed: true }],
};
/** The usual sign of a gate, around (0, 0). */
function signOf(gate: Gate): readonly Shape[] {
  const ring: Shape = { circle: [0.5 + RING, 0, RING] };
  switch (gate) {
    case 'and':
    case 'or':
      return BODIES[gate];
    case 'nand':
      return [...BODIES.and, ring];
    case 'nor':
      return [...BODIES.or, ring];
    case 'xor':
      return [...BODIES.or, { arc: [-1.13, 0, 0.64, -51, 51] }];
    case 'buffer':
      return BODIES.not;
    case 'not':
      return [...BODIES.not, ring];
    case 'schmitt':
      return [...BODIES.not, ring, { line: [-0.35, 0.15, -0.1, 0.15, -0.1, -0.15, 0.1, -0.15] }, { line: [-0.2, 0.15, -0.2, -0.15, -0.1, -0.15] }];
  }
}

/** A shape of a sign at its size, `right` and `down` from the middle. */
function placedAt(shape: Shape, right: number, down: number): Shape {
  const [x, y] = [(v: number): number => SIGN * v + right, (v: number): number => SIGN * v + down];
  if ('line' in shape) return { ...shape, line: shape.line.map((v, i) => (i % 2 ? y(v) : x(v))) };
  if ('circle' in shape) return { ...shape, circle: [x(shape.circle[0]), y(shape.circle[1]), SIGN * shape.circle[2]] };
  if ('arc' in shape) return { arc: [x(shape.arc[0]), y(shape.arc[1]), SIGN * shape.arc[2], shape.arc[3], shape.arc[4]] };
  return { ...shape, at: [x(shape.at[0]), y(shape.at[1])] };
}

/** `half` is half the width of the box, in grid squares. Its pins are one further out. */
export function chipBox(pins: readonly ChipPin[], title: string, half: number, gate?: Gate): Pick<PartDef, 'pins' | 'symbol'> {
  const rows = pins.length / 2;
  // On whole squares, with the middle of the box as near (0, 0) as can be.
  const top = -Math.floor((rows - 1) / 2);
  const placed = pins.map(([id, , name, role, about], i): PinDef => {
    const left = i < rows;
    return { id, name: `${i + 1}: ${name}`, x: left ? -half - 1 : half + 1, y: top + (left ? i : pins.length - 1 - i), role, about };
  });
  const [up, down] = [top - 1.75, top + rows - 0.3];
  const symbol: Shape[] = [
    { line: [-half, up, half, up, half, down, -half, down], closed: true },
    { arc: [0, up, 0.3, 0, 180] },
    { text: title, at: [0, up + 0.75], size: TEXT },
  ];
  placed.forEach(({ x, y }, i) => {
    const side = Math.sign(x);
    const [, short, , , , mark] = pins[i]!;
    const low = mark === 'low' || mark === 'low-clock';
    const clock = mark === 'clock' || mark === 'low-clock';
    symbol.push({ line: [x, y, side * (half + (low ? 2 * RING : 0)), y] });
    if (low) symbol.push({ circle: [side * (half + RING), y, RING] });
    if (clock) symbol.push({ line: [side * half, y - 0.22, side * (half - 0.32), y, side * half, y + 0.22] });
    symbol.push(label(short, side, half - (clock ? 0.42 : 0.15), y, TEXT));
  });
  if (gate) symbol.push(...signOf(gate).map((shape) => placedAt(shape, /^(nand|nor|not|schmitt)$/.test(gate) ? -SIGN * RING : 0, top + (rows - 1) / 2)));
  return { pins: placed, symbol };
}
