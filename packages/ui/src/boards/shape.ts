// What the model of a board is made of, worked out from the board's data alone: no drawing here, only numbers.
// The same answers serve the 3D model, the flat drawing and the tests, so the three cannot disagree.
//
// Board lengths are millimetres: x to the right and y down, seen from above, z up from the top of the board.
// The world has the board's middle at its middle, with y up: see `toWorld`.
import type { BoardDef, BoardPin, Solid } from '@anu/contract';
import type { Vec3 } from './orbit.ts';

/** The step between the pins of a header: a tenth of an inch. */
export const PITCH = 2.54;
const NEAR = 0.06;

/** How far the bare metal of a pin strip reaches past its plastic, and above the board. Usual sizes, not from the board's data. */
export const PIN_BELOW = 6;
export const PIN_ABOVE = 1.4;
/** How thick the square pin of a strip is. */
export const PIN_THICK = 0.64;

export interface Box {
  readonly min: Vec3;
  readonly max: Vec3;
}

export const toWorld = (board: BoardDef, x: number, y: number, z = 0): Vec3 => [x - board.size[0] / 2, z, y - board.size[1] / 2];

/** The outline, clockwise as seen from above. A board without one is a rectangle. */
export function outlineOf(board: BoardDef): readonly (readonly [number, number])[] {
  const [w, d] = board.size;
  return board.outline ?? [[0, 0], [w, 0], [w, d], [0, d]];
}

/** Half the length and half the width of a solid, as it lies on the board (a turned one is wider). */
function halves(solid: Solid): readonly [number, number] {
  if ('round' in solid) return [solid.round / 2, solid.round / 2];
  const [w, d] = solid.box;
  const a = ((solid.angle ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return [(w * c + d * s) / 2, (w * s + d * c) / 2];
}

/** The room a solid takes on the board: left, top, right, bottom. */
export function footprint(solid: Solid): readonly [left: number, top: number, right: number, bottom: number] {
  const [hx, hy] = halves(solid);
  return [solid.at[0] - hx, solid.at[1] - hy, solid.at[0] + hx, solid.at[1] + hy];
}

const holds = (solid: Solid, x: number, y: number): boolean => {
  const [l, t, r, b] = footprint(solid);
  return x > l - NEAR && x < r + NEAR && y > t - NEAR && y < b + NEAR;
};

const under = (solid: Solid): boolean => (solid.z ?? 0) < 0;
/** A socket for pins is 8.5 mm high. The plastic round bare pins is one step of 2.54 mm. */
const low = (solid: Solid): boolean => solid.height < 4;

/** How a pin is made. `socket`: a hole in a header on the board. `post`: a bare pin that stands up out of a low strip on the board. `strip`: a metal pin that goes down through a strip under the board. `pad`: only a ring of metal. */
export interface PinShape {
  readonly pin: BoardPin;
  readonly style: 'socket' | 'post' | 'strip' | 'pad';
  /** The solid that holds it: its index in the board's `solids`. */
  readonly holder: number | null;
  /** Where its metal ends, above and below, as z. */
  readonly top: number;
  readonly bottom: number;
  /** Half the way to its nearest neighbour, half a step at most: the contacts of an edge connector stand closer than pins. */
  readonly half: number;
}

export function pinShapes(board: BoardDef): PinShape[] {
  return board.pins.map((pin) => {
    const half = Math.min(PITCH, ...board.pins.filter((o) => o !== pin).map((o) => Math.hypot(o.x - pin.x, o.y - pin.y))) / 2;
    const holder = board.solids.findIndex((s) => s.material === 'plastic' && 'box' in s && holds(s, pin.x, pin.y));
    const solid = board.solids[holder];
    if (!solid) return { pin, style: 'pad', holder: null, top: 0.05, bottom: -board.size[2], half };
    const z = solid.z ?? 0;
    if (under(solid)) return { pin, style: 'strip', holder, top: PIN_ABOVE, bottom: z - PIN_BELOW, half };
    // The end of a bare pin sticks out a little under the board, where it is soldered.
    if (low(solid)) return { pin, style: 'post', holder, top: z + solid.height + PIN_BELOW, bottom: -board.size[2] - 1, half };
    return { pin, style: 'socket', holder, top: z + solid.height, bottom: 0, half };
  });
}

/**
 * What a solid is drawn as. The data gives a box or a cylinder and a material; the rest follows from where it stands:
 * - `socket`, `post`, `strip`: plastic that holds pins of the board
 * - `plug`: it stands out over the edge, so a cable goes in there
 * - `header`: plastic whose sides are whole steps of 2.54 mm, with nothing standing on it: a block of bare pins
 * - `chip`: gets legs. `seat`: something stands on it, so it is a base and has none
 * - `button`: low plastic. `light`: a white body, with or without a pin that works it. `can`: round metal
 */
export type SolidLook = 'socket' | 'post' | 'strip' | 'plug' | 'header' | 'chip' | 'seat' | 'button' | 'light' | 'can' | 'plain';

/** The side of the board a solid stands out over, if it does. */
export function mouthOf(board: BoardDef, solid: Solid): 'left' | 'top' | 'right' | 'bottom' | null {
  const [l, t, r, b] = footprint(solid);
  const [w, d] = board.size;
  const out = [
    ['left', -l],
    ['top', -t],
    ['right', r - w],
    ['bottom', b - d],
  ] as const;
  const [side, by] = out.reduce((a, c) => (c[1] > a[1] ? c : a));
  return by > 0.2 ? side : null;
}

export function lookOf(board: BoardDef, index: number): SolidLook {
  const solid = board.solids[index]!;
  if (solid.light || solid.material === 'white') return 'light';
  const plastic = solid.material === 'plastic';
  if (plastic && 'box' in solid && board.pins.some((p) => holds(solid, p.x, p.y))) return under(solid) ? 'strip' : low(solid) ? 'post' : 'socket';
  if (mouthOf(board, solid) && (plastic || solid.material === 'metal')) return 'plug';
  const top = (solid.z ?? 0) + solid.height;
  const carries = board.solids.some((o) => o !== solid && Math.abs((o.z ?? 0) - top) < 0.6 && holds(solid, o.at[0], o.at[1]));
  if (carries) return 'seat';
  if (solid.material === 'chip') return 'chip';
  if ('round' in solid) return solid.material === 'metal' ? 'can' : 'plain';
  const steps = solid.box.map((side) => side / PITCH);
  if (plastic && !under(solid) && steps.every((n) => n > 0.9 && Math.abs(n - Math.round(n)) < 0.03)) return 'header';
  if (plastic && !under(solid) && solid.height <= 3) return 'button';
  return 'plain';
}

/** Where the bare pins of a `header` stand, on the board. */
export function headerPins(solid: Solid): (readonly [x: number, y: number])[] {
  if (!('box' in solid)) return [];
  const [nx, ny] = solid.box.map((side) => Math.max(1, Math.round(side / PITCH))) as [number, number];
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([solid.at[0] + (i - (nx - 1) / 2) * PITCH, solid.at[1] + (j - (ny - 1) / 2) * PITCH]);
  return out;
}

export interface Leg {
  /** Its middle where it leaves the chip, from the chip's own middle, before the chip is turned. */
  readonly x: number;
  readonly y: number;
  /** The way it points, away from the chip. */
  readonly out: readonly [x: -1 | 0 | 1, y: -1 | 0 | 1];
  readonly width: number;
}

/**
 * The legs of a chip. They are drawn to give the look of its case, and are not counted from a source:
 * a chip that stands above the board has the wide legs of a case with two rows, 2.54 mm apart (which gives the 28 legs of the Uno's chip),
 * a square one has legs on four sides, any other on its two long sides.
 */
export function legsOf(solid: Solid): Leg[] {
  if (!('box' in solid)) return [];
  const [w, d] = solid.box;
  const raised = (solid.z ?? 0) > 0.5;
  const square = !raised && Math.max(w, d) / Math.min(w, d) < 1.25;
  const step = raised ? PITCH : square ? 0.8 : 1.27;
  const legs: Leg[] = [];
  const row = (length: number, place: (along: number) => Leg): void => {
    const n = raised ? Math.max(1, Math.round(length / step)) : Math.max(1, Math.floor((length - step * 0.9) / step) + 1);
    for (let i = 0; i < n; i++) legs.push(place((i - (n - 1) / 2) * step));
  };
  const width = step * 0.42;
  const sides = square ? (['x', 'y'] as const) : w >= d ? (['x'] as const) : (['y'] as const);
  for (const along of sides) {
    for (const way of [-1, 1] as const) {
      if (along === 'x') row(w, (a) => ({ x: a, y: (way * d) / 2, out: [0, way], width }));
      else row(d, (a) => ({ x: (way * w) / 2, y: a, out: [way, 0], width }));
    }
  }
  return legs;
}

/** The way the words on a part run on the board: degrees clockwise from "left to right", seen from above. */
export function printTurn(solid: Solid): number {
  if (solid.textTurn !== undefined) return solid.textTurn;
  const upright = 'box' in solid && solid.box[1] > solid.box[0] * 1.2;
  return (solid.angle ?? 0) + (upright ? 90 : 0);
}

/**
 * The same for the name of a board in its free spot. Upright names run downwards: with its USB socket at the top,
 * a real Uno has its name so (D117: it was printed upside down).
 */
export const nameTurn = ([l, t, r, b]: readonly [number, number, number, number]): number => (b - t > (r - l) * 1.3 ? 90 : 0);

/** Where a pin's name is printed on the board, and how much room it has. */
export interface LabelSpot {
  readonly pin: string;
  readonly text: string;
  /** Where the text begins or ends, on the board. */
  readonly x: number;
  readonly y: number;
  /** The way the text runs from there: `right`, `left`, or upright `down` and `up` for pins in a row from left to right. */
  readonly runs: 'right' | 'left' | 'down' | 'up';
  /** Millimetres until something is in the way. */
  readonly room: number;
}

export function labelSpots(board: BoardDef, shapes: readonly PinShape[] = pinShapes(board)): LabelSpot[] {
  const [w, d] = board.size;
  const onTop = board.solids.filter((s) => !under(s));
  const spots = shapes.map(({ pin, holder, half }): LabelSpot => {
    const solid = holder === null ? undefined : board.solids[holder];
    // A row that runs down the board has its names beside it; a row that runs across has them below or above.
    const down = board.pins.some((o) => o !== pin && Math.abs(o.x - pin.x) < NEAR && Math.abs(Math.abs(o.y - pin.y) - PITCH) < NEAR);
    const across = !down && board.pins.some((o) => o !== pin && Math.abs(o.y - pin.y) < NEAR && Math.abs(Math.abs(o.x - pin.x) - PITCH) < NEAR);
    const [at, other, size] = across ? [pin.y, pin.x, d] : [pin.x, pin.y, w];
    const inward = at < size / 2 ? 1 : -1;
    const clear = solid && !under(solid) ? PITCH / 2 + 0.35 : 1.25;
    const start = at + inward * clear;
    // The nearest thing on the board that the text would run into.
    let room = Math.abs(size / 2 - start) - 0.3;
    // Closer together than the letters are high: the names would run into one another.
    if (half * 2 < LABEL_HIGH) room = 0;
    // Behind another pin of the same header: the name would lie under it.
    const place = (p: BoardPin): readonly [number, number] => (across ? [p.y, p.x] : [p.x, p.y]);
    if (solid && shapes.some((o) => o.holder === holder && Math.abs(place(o.pin)[1] - other) < NEAR && (place(o.pin)[0] - at) * inward > NEAR)) room = 0;
    for (const s of onTop) {
      if (s === solid) continue;
      const [l, t, r, b] = footprint(s);
      const [lo, hi, from, to] = across ? [l, r, t, b] : [t, b, l, r];
      if (other < lo - LABEL_HIGH / 2 || other > hi + LABEL_HIGH / 2) continue;
      // It begins under this one already: a pin in the middle of a full board.
      if (start > from && start < to) room = 0;
      const gap = inward > 0 ? from - start : start - to;
      if (gap > -0.5) room = Math.min(room, gap - 0.25);
    }
    const runs = across ? (inward > 0 ? 'down' : 'up') : inward > 0 ? 'right' : 'left';
    return { pin: pin.id, text: pin.name, x: across ? pin.x : start, y: across ? start : pin.y, runs, room: Math.max(0, room) };
  });
  // Where two names would lie on one another, the longer row of pins keeps its names.
  const row = (spot: LabelSpot): number => spots.filter((o) => o.runs === spot.runs && (spot.runs === 'down' || spot.runs === 'up' ? o.y === spot.y : o.x === spot.x)).length;
  const printed: (readonly [number, number, number, number])[] = [];
  const hidden = new Set<LabelSpot>();
  for (const spot of [...spots].sort((a, b) => row(b) - row(a))) {
    if (spot.room < MIN_ROOM) continue;
    const box = labelBox(spot);
    if (printed.some((o) => box[0] < o[2] && o[0] < box[2] && box[1] < o[3] && o[1] < box[3])) hidden.add(spot);
    else printed.push(box);
  }
  return spots.map((spot) => (hidden.has(spot) ? { ...spot, room: 0 } : spot));
}

/** Which way the names of a part's pins go: away from the part, so that they never lie on it or on one another. */
export function waysOut(pins: readonly Vec3[], middle: Vec3): Vec3[] {
  const steps = (axis: 0 | 2): number => new Set(pins.map((p) => Math.round(p[axis] * 2))).size;
  const [columns, rows] = [steps(0), steps(2)];
  // Two legs have nothing between them: their names go to the sides. Rows that run from left to right have them before and behind.
  const across = pins.length === 2 ? columns < rows : columns >= rows;
  return pins.map(([x, , z]): Vec3 => (across ? [0, 0, z < middle[2] - PITCH ? -1 : 1] : [x < middle[0] ? -1 : 1, 0, 0]));
}

/** Everything of the board, in the world: for the camera and the shadows. */
export function boundsOf(board: BoardDef, shapes: readonly PinShape[] = pinShapes(board)): Box {
  const [w, d, t] = board.size;
  let [x0, y0, x1, y1, z0, z1] = [0, 0, w, d, -t, 0];
  for (const s of board.solids) {
    const [l, top, r, b] = footprint(s);
    [x0, y0, x1, y1] = [Math.min(x0, l), Math.min(y0, top), Math.max(x1, r), Math.max(y1, b)];
    [z0, z1] = [Math.min(z0, s.z ?? 0), Math.max(z1, (s.z ?? 0) + s.height)];
  }
  board.solids.forEach((s, i) => {
    if (lookOf(board, i) === 'header') z1 = Math.max(z1, (s.z ?? 0) + s.height + PIN_BELOW);
  });
  for (const p of shapes) [z0, z1] = [Math.min(z0, p.bottom), Math.max(z1, p.top)];
  return { min: toWorld(board, x0, y0, z0), max: toWorld(board, x1, y1, z1) };
}

/** Something the pointer can be on: a pin, a part of the board, or the board itself. */
export interface Target {
  readonly box: Box;
  readonly pin?: string;
  /** The index in the board's `solids`. */
  readonly solid?: number;
}

/** An upright box that lies wholly on a turned part. The room it takes as a whole would reach over pins beside it. */
function within(solid: Solid & { readonly box: readonly [number, number] }): readonly [number, number, number, number] {
  const a = ((solid.angle ?? 0) * Math.PI) / 180;
  const half = Math.min(...solid.box) / 2 / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
  return [solid.at[0] - half, solid.at[1] - half, solid.at[0] + half, solid.at[1] + half];
}

export function targetsOf(board: BoardDef, shapes: readonly PinShape[] = pinShapes(board)): Target[] {
  const [w, d, t] = board.size;
  const pins = shapes.map(({ pin, top, bottom, style, half }): Target => {
    // A little larger than the header round it, so the pin is found before its header.
    const lift = style === 'pad' ? 0.3 : 0.05;
    return { pin: pin.id, box: { min: toWorld(board, pin.x - half, pin.y - half, bottom - 0.05), max: toWorld(board, pin.x + half, pin.y + half, top + lift) } };
  });
  const solids = board.solids.map((s, solid): Target => {
    const [l, top, r, b] = 'box' in s && (s.angle ?? 0) % 90 !== 0 ? within(s) : footprint(s);
    // The bare metal of a pin that is bent over the edge is that pin.
    const own = s.material === 'gold' ? shapes.find(({ pin }) => holds(s, pin.x, pin.y))?.pin.id : undefined;
    return { ...(own === undefined ? {} : { pin: own }), solid, box: { min: toWorld(board, l, top, s.z ?? 0), max: toWorld(board, r, b, (s.z ?? 0) + s.height) } };
  });
  return [...pins, ...solids, { box: { min: toWorld(board, 0, 0, -t), max: toWorld(board, w, d, 0) } }];
}

/** What a ray from `from` in the direction `way` meets first. */
export function hit(targets: readonly Target[], from: Vec3, way: Vec3): Target | undefined {
  let best: Target | undefined;
  let nearest = Infinity;
  for (const target of targets) {
    let [enter, leave] = [0, Infinity];
    for (let axis = 0; axis < 3; axis++) {
      const [o, v, lo, hi] = [from[axis]!, way[axis]!, target.box.min[axis]!, target.box.max[axis]!];
      if (Math.abs(v) < 1e-12) {
        if (o < lo || o > hi) enter = Infinity;
        continue;
      }
      const [a, b] = [(lo - o) / v, (hi - o) / v];
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    if (enter <= leave && enter < nearest) [best, nearest] = [target, enter];
  }
  return best;
}

function onBoard(board: BoardDef, x: number, y: number): boolean {
  const line = outlineOf(board);
  let within = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [line[i]!, line[j]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

/** How tall the printed names of the pins are, and about how wide one letter is. */
export const LABEL_HIGH = 1.5;
/** With less room than this beside a pin, its name could not be read: then none is printed, as on the real boards. */
export const MIN_ROOM = 0.9;
const LETTER = 0.95;

/** The room a pin's printed name takes: left, top, right, bottom. */
export function labelBox(spot: LabelSpot): readonly [left: number, top: number, right: number, bottom: number] {
  const long = Math.min(spot.room, spot.text.length * LETTER);
  const half = LABEL_HIGH / 2;
  switch (spot.runs) {
    case 'right':
      return [spot.x, spot.y - half, spot.x + long, spot.y + half];
    case 'left':
      return [spot.x - long, spot.y - half, spot.x, spot.y + half];
    case 'down':
      return [spot.x - half, spot.y, spot.x + half, spot.y + long];
    case 'up':
      return [spot.x - half, spot.y - long, spot.x + half, spot.y];
  }
}

/**
 * The largest empty rectangle on top of the board, where its name is printed: left, top, right, bottom.
 * Null when the board is too full for one.
 */
export function freeSpot(board: BoardDef, spots: readonly LabelSpot[] = labelSpots(board)): readonly [left: number, top: number, right: number, bottom: number] | null {
  const STEP = 0.5;
  const [w, d] = board.size;
  const [nx, ny] = [Math.floor(w / STEP), Math.floor(d / STEP)];
  const taken: (readonly [number, number, number, number])[] = [
    ...board.solids.filter((s) => !under(s)).map((s) => footprint(s)),
    ...board.pins.map((p) => [p.x - PITCH / 2, p.y - PITCH / 2, p.x + PITCH / 2, p.y + PITCH / 2] as const),
    ...board.holes.map((h) => [h.x - h.d / 2, h.y - h.d / 2, h.x + h.d / 2, h.y + h.d / 2] as const),
    ...spots.map(labelBox),
  ];
  const MARGIN = 0.8;
  const free = (i: number, j: number): boolean => {
    const [x, y] = [(i + 0.5) * STEP, (j + 0.5) * STEP];
    if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => onBoard(board, x + a! * MARGIN, y + b! * MARGIN))) return false;
    return !taken.some(([l, t, r, b]) => x > l - MARGIN && x < r + MARGIN && y > t - MARGIN && y < b + MARGIN);
  };
  // The largest rectangle under a skyline, row after row.
  const high = new Array<number>(nx).fill(0);
  let best: readonly [number, number, number, number] | null = null;
  let most = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) high[i] = free(i, j) ? high[i]! + 1 : 0;
    const stack: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const now = i < nx ? high[i]! : 0;
      while (stack.length && high[stack.at(-1)!]! >= now) {
        const tall = high[stack.pop()!]!;
        const from = stack.length ? stack.at(-1)! + 1 : 0;
        // A name needs a long room more than a large one: a thin strip is of no use.
        const [cols, rows] = [i - from, tall];
        const worth = Math.min(cols, rows) >= 5 ? cols * rows : 0;
        if (worth > most) [most, best] = [worth, [from * STEP, (j + 1 - tall) * STEP, i * STEP, (j + 1) * STEP]];
      }
      stack.push(i);
    }
  }
  return best;
}
