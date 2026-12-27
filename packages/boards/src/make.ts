// The small tools that turn a short description of a board into its full data.
import type { BoardPin, Solid } from '@anu/contract';

/** A pin without its place. */
export type PinFacts = Omit<BoardPin, 'x' | 'y'>;

/** The step between the pins of a header: a tenth of an inch. */
export const PITCH = 2.54;
const WAYS = { down: [0, 1], up: [0, -1], right: [1, 0], left: [-1, 0] } as const;
/** How high the plastic of a usual pin strip is. */
const STRIP = 2.54;

/** To a thousandth of a millimetre: adding steps leaves tails such as 8.590000000000002. */
const tidy = (mm: number): number => Math.round(mm * 1000) / 1000;

/** Pins in a straight line from (x, y), one step apart. Null leaves a place empty. */
export function line(x: number, y: number, way: keyof typeof WAYS, pins: readonly (PinFacts | null)[]): BoardPin[] {
  const [dx, dy] = WAYS[way];
  return pins.flatMap((pin, i) => (pin ? [{ ...pin, x: tidy(x + dx * i * PITCH), y: tidy(y + dy * i * PITCH) }] : []));
}

/** A ground pin. The number tells the ground pins of a board apart. */
export const ground = (n: number, name = 'GND'): PinFacts => ({ id: `gnd${n}`, name, kind: 'ground', functions: ['ground'], volts: 0, amps: null });

/** The plastic round some pins: half a step wider on every side. */
function round(pins: readonly BoardPin[]): { readonly at: readonly [number, number]; readonly box: readonly [number, number] } {
  const [xs, ys] = [pins.map((p) => p.x), pins.map((p) => p.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { at: [tidy((x0 + x1) / 2), tidy((y0 + y1) / 2)], box: [tidy(x1 - x0 + PITCH), tidy(y1 - y0 + PITCH)] };
}

/** A pin strip under the board, for a breadboard. `thick` is the board's own thickness. */
export const strip = (name: string, thick: number, pins: readonly BoardPin[]): Solid => ({ ...round(pins), z: tidy(-thick - STRIP), height: STRIP, material: 'plastic', name });

/** A header on top of the board. 8.5 mm is the usual one that takes wires. */
export const header = (name: string, pins: readonly BoardPin[], height = 8.5): Solid => ({ ...round(pins), height, material: 'plastic', name });

type Point = readonly [x: number, y: number];

/** A quarter of a circle, clockwise seen from above. It begins at `from` degrees: 0 is to the right, 90 down. */
export const quarter = (x: number, y: number, r: number, from: 0 | 90 | 180 | 270): Point[] =>
  [0, 18, 36, 54, 72, 90].map((step) => {
    const a = ((from + step) * Math.PI) / 180;
    return [tidy(x + r * Math.cos(a)), tidy(y + r * Math.sin(a))];
  });

/** The outline of a board with four round corners. */
export const rounded = (w: number, d: number, r: number): Point[] => [
  ...quarter(r, r, r, 180),
  ...quarter(w - r, r, r, 270),
  ...quarter(w - r, d - r, r, 0),
  ...quarter(r, d - r, r, 90),
];
