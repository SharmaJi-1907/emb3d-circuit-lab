// Puts the open circuit on the breadboard as a careful person would, so that it is electrically the schematic:
// every leg goes into a free strip or a strip of its own net, and wiring.ts joins the strips of each net.
//
// Parts are placed one after another in the order they were made, and each looks only at those before it. So a new
// part never moves the others. A place the user chose comes first, if it joins nothing that the schematic does not join.
import type { Body, Circuit, Part, PartDef, PartId, Turn } from '@anu/contract';
import { MAX_BENCH_BOARDS, netsOf, type DefOf } from '@anu/document';
import { BOARD_SIZE, COLS, LAST_STEP, PITCH, rowAt, stepOf, type Hole } from './board.ts';
import { legHoles, type BenchPlan, type Stand } from './plan.ts';
import { MAX_LEGS, stripId, Table, type Rect, type Strip } from './table.ts';
import { wireUp, type NetToJoin, type TablePin } from './wiring.ts';

/**
 * The room a part's model takes on the table, in millimetres from its first leg (from its middle for a part that lies
 * beside the board): x to the right, z towards the viewer. Measured on the 3D model, which reaches further than the
 * body alone: a servo has ears, a display hangs to one side of its pins.
 */
export interface Room {
  readonly x: readonly [from: number, to: number];
  readonly z: readonly [from: number, to: number];
}
export type RoomOf = (part: Part, def: PartDef) => Room | null;

interface Item {
  readonly part: Part;
  readonly body: Body;
  readonly room: Room | null;
  /** The nets of the whole circuit that join more than one pin: a leg in one of them gets a wire or a neighbour sooner or later. */
  readonly wired: ReadonlySet<number>;
  /** The net of each leg, in the order of `body.legs`. */
  readonly nets: readonly number[];
}

/** The legs of a part for one way of turning it, in holes from its first leg. */
interface Shape {
  readonly turn: Turn;
  readonly cols: readonly number[];
  readonly steps: readonly number[];
  /** Its body, in millimetres from the first leg: along and away. */
  readonly box: readonly [x0: number, x1: number, z0: number, z1: number];
}

/** The first column for parts: the two before it stay free for the wires that join the rails. */
const FIRST_COL = 5;
/** Free room that bodies keep between them, millimetres. */
const ROOM = 0.4;
/** Where parts beside the breadboard lie: in front of it, from its left end. */
const BESIDE_GAP = 14;

/** Without `room`, the body is taken to sit over the middle of its legs with the size its data gives. */
function shapeOf(body: Body, turn: Turn, room: Room | null): Shape {
  const first = body.legs[0] ?? { col: 0, row: 0 };
  const cols: number[] = [];
  const steps: number[] = [];
  for (const leg of body.legs) {
    const [along, away] = [leg.col - first.col, leg.row - first.row];
    cols.push(turn === 0 ? along : turn === 1 ? away : turn === 2 ? -along : -away);
    steps.push(turn === 0 ? away : turn === 1 ? -along : turn === 2 ? -away : along);
  }
  const [low, high] = [Math.min(...legsAlong(body)), Math.max(...legsAlong(body))].map((n) => n * PITCH) as [number, number];
  const rows = body.legs.map((leg) => (leg.row - first.row) * PITCH);
  // The body sits over the middle of its legs. Legs that reach further than the body are bare wire: nothing stands under them.
  const half = Math.max(body.size[0], high - low + 1.2) / 2;
  const along: [number, number] = room ? [room.x[0], room.x[1]] : [(low + high) / 2 - half, (low + high) / 2 + half];
  const deep = Math.max(body.size[1], Math.max(...rows) - Math.min(...rows) + 1.2) / 2;
  const middle = (Math.min(...rows) + Math.max(...rows)) / 2;
  // A small board with one row of pins along its edge lies flat, towards the viewer from its pins: that is how the models are made.
  // The distance sensor is the exception: it stands upright over its pins.
  const hangs = body.legs.length >= 4 && rows.every((r) => r === 0) && body.size[1] >= 10 && body.shape !== 'ultrasonic';
  const away: [number, number] = room ? [-room.z[1], -room.z[0]] : hangs ? [PIN_EDGE - body.size[1], PIN_EDGE] : [middle - deep, middle + deep];
  const box: Shape['box'] =
    turn === 0 ? [...along, ...away] : turn === 1 ? [...away, -along[1], -along[0]] : turn === 2 ? [-along[1], -along[0], -away[1], -away[0]] : [-away[1], -away[0], ...along];
  return { turn, cols, steps, box };
}

const legsAlong = (body: Body): number[] => body.legs.map((leg) => leg.col - (body.legs[0]?.col ?? 0));
/** How far the pins of such a small board are from its edge, millimetres. */
const PIN_EDGE = 1.9;

const rectAt = (shape: Shape, board: number, col: number, step: number): Rect => ({
  board,
  x0: col * PITCH + shape.box[0],
  x1: col * PITCH + shape.box[1],
  z0: step * PITCH + shape.box[2],
  z1: step * PITCH + shape.box[3],
});

/** Rows a careful person uses for parts, best first: the outer rows stay free for wires. Near side before far side. */
const ROW_COST: readonly number[] = [1.2, 0, 0.15, 0.1, 1.2, Infinity, Infinity, 1.5, 0.4, 0.45, 0.3, 1.5];
const NEAR_STEPS: readonly number[] = [0, 1, 2, 3, 4];
const FAR_STEPS: readonly number[] = [7, 8, 9, 10, 11];
const SIDES: readonly number[] = [-1, 1, -2, 2];

/**
 * How good a place is for a part: lower is better, Infinity when it cannot stand there at all.
 * `strict`: also keep room to other bodies. A place the user chose need only be electrically right.
 */
function costAt(table: Table, item: Item, shape: Shape, board: number, col: number, step: number, known: (net: number) => 'rail' | boolean, strict: boolean): number {
  const { cols, steps } = shape;
  // First whether it can stand there at all, which is cheap and mostly answers no.
  for (let i = 0; i < cols.length; i++) {
    const [c, s] = [col + (cols[i] ?? 0), step + (steps[i] ?? 0)];
    if (c < 1 || c > COLS || s < 0 || s > LAST_STEP || s === 5 || s === 6 || !table.free(board, c, s)) return Infinity;
    const strip = stripId(board, c, s);
    const there = table.netOf(strip);
    if (there !== undefined && there !== item.nets[i]) return Infinity;
    let mine = 1;
    for (let j = 0; j < i; j++) {
      if (stripId(board, col + (cols[j] ?? 0), step + (steps[j] ?? 0)) !== strip) continue;
      // Two of its own legs in one strip are joined by the board: only right when the schematic joins them too.
      if (item.nets[j] !== item.nets[i]) return Infinity;
      mine++;
    }
    if (table.legsIn(strip) + mine > MAX_LEGS) return Infinity;
  }
  // Where the user puts it, it may stand close; where Anu puts it, it keeps some room.
  const [x, z, room] = [col * PITCH, step * PITCH, strict ? ROOM : 0];
  if (table.hits(board, x + shape.box[0] - room, x + shape.box[1] + room, z + shape.box[2] - room, z + shape.box[3] + room)) return Infinity;
  if (!strict) return 0;

  const left = col + Math.min(...cols);
  let cost = 0.03 * left + (left < FIRST_COL ? 3 : 0) + 60 * board + (ROW_COST[step] ?? Infinity) + turnCost(shape);
  for (let i = 0; i < cols.length; i++) {
    const [c, s] = [col + (cols[i] ?? 0), step + (steps[i] ?? 0)];
    const strip = stripId(board, c, s);
    const net = item.nets[i] ?? -1;
    let first = true;
    for (let j = 0; j < i && first; j++) first = stripId(board, col + (cols[j] ?? 0), step + (steps[j] ?? 0)) !== strip;
    if (!first) continue;
    const has = known(net);
    // A leg that will get a wire needs a hole beside it that its own body does not cover.
    if ((has || item.wired.has(net)) && !roomBeside(table, shape, board, col, step, c, s)) cost += NO_ROOM;
    if (table.netOf(strip) !== undefined) {
      // A leg in a strip that its net already has needs no wire.
      cost -= 2.5;
      continue;
    }
    if (has === 'rail') cost += 0.6;
    else if (has) {
      const near = (table.strips.get(net) ?? []).reduce((best, t) => (t.board === board ? Math.min(best, Math.abs(t.col - c)) : best), 20);
      cost += 2 + 0.04 * near;
    }
    // Space for wires and fingers: other parts' legs are not right beside this one, unless they belong together.
    for (const d of SIDES) {
      const beside = c + d >= 1 && c + d <= COLS ? table.netOf(stripId(board, c + d, s)) : undefined;
      if (beside !== undefined && !item.nets.includes(beside)) cost += Math.abs(d) === 1 ? 1.2 : 0.5;
    }
  }
  return cost;
}

/** A place where a wire would have to go under the part itself is only taken when there is no other. */
const NO_ROOM = 1000;

/** Whether the strip of a leg at (c, s) has a free hole that no body covers: not one that stands there, and not the part's own at (col, step). */
function roomBeside(table: Table, shape: Shape, board: number, col: number, step: number, c: number, s: number): boolean {
  const [x, x0, x1, z0, z1] = [c * PITCH, col * PITCH + shape.box[0], col * PITCH + shape.box[1], step * PITCH + shape.box[2], step * PITCH + shape.box[3]];
  for (const other of s < 5 ? NEAR_STEPS : FAR_STEPS) {
    if (other === s || !table.free(board, c, other)) continue;
    const under = x > x0 && x < x1 && other * PITCH > z0 && other * PITCH < z1;
    if (!under && !table.covered(board, c, other) && !shape.steps.some((d, i) => step + d === other && col + (shape.cols[i] ?? 0) === c)) return true;
  }
  return false;
}

/** The ways a part may be turned by Anu, and the rows its first leg may go in. */
function waysOf({ body, room }: Item): { shapes: Shape[]; steps: readonly number[] } {
  const rows = body.legs.map((l) => l.row);
  const across = Math.max(...rows) - Math.min(...rows);
  if (body.mounts === 'gap' && across >= 3) {
    // Over the gap, as near to its middle as the holes allow: a 300-mil chip in rows e and f, a 600-mil one in d and h.
    return { shapes: [shapeOf(body, 0, room)], steps: [4 - Math.floor((across - 3) / 2)] };
  }
  // A part with its legs in one row may also be turned round, and stand across the gap.
  return { shapes: (across === 0 ? ([0, 2, 1, 3] as const) : ([0] as const)).map((turn) => shapeOf(body, turn, room)), steps: ALL_STEPS };
}

const ALL_STEPS: readonly number[] = Array.from({ length: LAST_STEP + 1 }, (_, i) => i);
const turnCost = (shape: Shape): number => (shape.turn % 2 ? 0.5 : shape.turn ? 0.2 : 0);

function findPlace(table: Table, item: Item, known: (net: number) => 'rail' | boolean): { shape: Shape; at: Hole; cost: number } | null {
  const { shapes, steps } = waysOf(item);
  let best: { shape: Shape; at: Hole; cost: number } | null = null;
  let least = Infinity;
  const tryAt = (shape: Shape, board: number, col: number, step: number): void => {
    const row = rowAt(step);
    if (row === undefined) return;
    const cost = costAt(table, item, shape, board, col, step, known, true);
    if (cost < least) [least, best] = [cost, { shape, at: { board, col, row }, cost }];
  };
  // First beside what it belongs to: every place that puts one of its legs into a strip its net already has.
  item.nets.forEach((net, i) => {
    for (const strip of table.strips.get(net) ?? []) {
      for (const shape of shapes) {
        for (const legStep of strip.far ? FAR_STEPS : NEAR_STEPS) {
          const step = legStep - (shape.steps[i] ?? 0);
          if (steps.includes(step)) tryAt(shape, strip.board, strip.col - (shape.cols[i] ?? 0), step);
        }
      }
    }
  });
  // Then anywhere, from the left. What a place costs at least is known before looking, so most are never looked at.
  const wires = item.nets.reduce((sum, net, i) => {
    const has = item.nets.indexOf(net) === i ? known(net) : false;
    return sum + (has === 'rail' ? 0.6 : has ? 2 : 0);
  }, 0);
  for (let board = 0; board < Math.min(table.boards + 1, MAX_BENCH_BOARDS); board++) {
    for (const shape of shapes) {
      const left = Math.min(...shape.cols);
      for (const step of steps) {
        const floor = 60 * board + (ROW_COST[step] ?? Infinity) + turnCost(shape) + wires;
        for (let col = Math.max(1, 1 - left); col <= COLS && floor + 0.03 * (col + left) < least; col++) tryAt(shape, board, col, step);
      }
    }
  }
  return best;
}

const isGround = (def: PartDef, role: string | undefined): boolean => role === 'ground' && (def.category === 'power' || def.category === 'board');
const isSupply = (def: PartDef, role: string | undefined): boolean => role === 'power' && (def.category === 'power' || def.category === 'board');

/** More parts than this are not laid out: finding their places would hold the window up, and a file from a stranger may hold thousands. */
export const MAX_BENCH_PARTS = 200;

/** `roomOf`: the room each part's model takes, when someone has measured it. Without it the sizes in the parts' data are used. */
export function layoutBench(circuit: Circuit, defOf: DefOf, roomOf?: RoomOf): BenchPlan {
  // Before anything that takes time.
  if (circuit.parts.size > MAX_BENCH_PARTS) return { boards: 1, stands: new Map(), jumpers: [], refused: [], homeless: [], open: [], under: [], tooBig: circuit.parts.size };
  const nets = netsOf(circuit, defOf, 0);
  // Every ground sign of a drawing is the same point, also without a wire between them: their nets are one net here.
  const signs = new Set([...circuit.parts.values()].flatMap((part) => (part.type === 'ground' ? [nets.of({ part: part.id, pin: defOf(part.type)?.pins[0]?.id ?? '' }) ?? -1] : [])));
  const earth = Math.min(...signs);
  const netOf = (part: PartId, pin: string): number => {
    const net = nets.of({ part, pin }) ?? -1;
    return signs.has(net) ? earth : net;
  };
  const table = new Table();
  const stands = new Map<PartId, Stand>();
  const refused: PartId[] = [];
  const homeless: PartId[] = [];
  /** The net on the minus rails: the ground signs' if there are any, else the minus of the first battery or board. One net only. */
  let ground: number | undefined = signs.size ? earth : undefined;
  let supply: number | undefined;
  const pins = new Map<number, TablePin[]>();
  const bridges = new Map<number, [Strip, Strip][]>();
  const order: number[] = [];
  const onBoard: Item[] = [];
  const beside: { part: Part; def: PartDef; body: Body }[] = [];
  const rooms = new Map<PartId, Room | null>();
  const [seenOnce, wired] = [new Set<number>(), new Set<number>()];

  // In the order the parts were added, which a saved project keeps: so the bench is the same after it is opened again.
  for (const part of [...circuit.parts.values()].sort((a, b) => (a.made ?? 0) - (b.made ?? 0))) {
    const def = defOf(part.type);
    if (!def) continue;
    for (const pin of def.pins) {
      const net = netOf(part.id, pin.id);
      if (net >= 0 && seenOnce.has(net)) wired.add(net);
      seenOnce.add(net);
      if (isGround(def, pin.role)) ground ??= net;
      else if (isSupply(def, pin.role)) supply ??= net;
    }
    if (!def.body) continue;
    rooms.set(part.id, roomOf?.(part, def) ?? null);
    if (def.body.mounts === 'beside') beside.push({ part, def, body: def.body });
    else if (def.body.legs.length) onBoard.push({ part, body: def.body, room: rooms.get(part.id) ?? null, wired, nets: def.body.legs.map((leg) => netOf(part.id, leg.pin)) });
  }
  const railOf = (net: number): '-' | '+' | null => (net === ground ? '-' : net === supply ? '+' : null);
  const seen = (net: number): void => void (order.includes(net) || order.push(net));

  let [x, z, deep] = [-BOARD_SIZE[0] / 2, BOARD_SIZE[1] / 2 + BESIDE_GAP, 0];
  /** What lies on the table: the first breadboard, then every part beside it. Millimetres. */
  const lying: Rect[] = [{ board: 0, x0: -BOARD_SIZE[0] / 2, x1: BOARD_SIZE[0] / 2, z0: -BOARD_SIZE[1] / 2, z1: BOARD_SIZE[1] / 2 }];
  /** Lays a part beside the breadboard: where the user put it if nothing lies there, else next in the row in front of the board. */
  const lay = (part: Part, body: Body, ids: readonly string[]): void => {
    const place = circuit.bench.get(part.id);
    const room = rooms.get(part.id);
    const size: readonly [number, number] = room ? [room.x[1] - room.x[0], room.z[1] - room.z[0]] : [body.size[0], body.size[1]];
    const rect = (mx: number, mz: number, turn: Turn): Rect => {
      const [long, wide] = turn % 2 ? [size[1], size[0]] : size;
      return { board: 0, x0: mx - long / 2, x1: mx + long / 2, z0: mz - wide / 2, z1: mz + wide / 2 };
    };
    // From the middle of the room a part takes to its own zero point: a part made for the breadboard has its first leg there.
    const cols = body.legs.map((leg) => leg.col - (body.legs[0]?.col ?? 0));
    const rows = body.legs.map((leg) => leg.row - (body.legs[0]?.row ?? 0));
    const [dx, dz] = room ? [-(room.x[0] + room.x[1]) / 2, -(room.z[0] + room.z[1]) / 2] : body.mounts === 'beside' || !body.legs.length ? [0, 0] : [(-(Math.min(...cols) + Math.max(...cols)) / 2) * PITCH, ((Math.min(...rows) + Math.max(...rows)) / 2) * PITCH];
    const taken = (at: Rect): boolean => lying.some((r) => at.x0 < r.x1 && at.x1 > r.x0 && at.z0 < r.z1 && at.z1 > r.z0);
    const wanted = place && 'x' in place ? rect(place.x - dx, place.y - dz, place.turn) : null;
    const clear = wanted && !taken(wanted);
    let at: { x: number; z: number; turn: Turn };
    if (place && 'x' in place && wanted && clear) {
      at = { x: place.x, z: place.y, turn: place.turn };
      lying.push(wanted);
    } else {
      if (place) refused.push(part.id);
      const [long, wide] = size;
      const wrap = (): void => {
        if (x > -BOARD_SIZE[0] / 2 && x + long > BOARD_SIZE[0] / 2) [x, z, deep] = [-BOARD_SIZE[0] / 2, z + deep + BESIDE_GAP, 0];
      };
      wrap();
      // Past whatever the user laid in this row.
      for (let tries = 0; tries < 400 && taken(rect(x + long / 2, z + wide / 2, 0)); tries++) {
        [x, deep] = [x + BESIDE_GAP, Math.max(deep, wide)];
        wrap();
      }
      at = { x: x + long / 2 + dx, z: z + wide / 2 + dz, turn: 0 };
      lying.push(rect(x + long / 2, z + wide / 2, 0));
      [x, deep] = [x + long + BESIDE_GAP, Math.max(deep, wide)];
    }
    stands.set(part.id, { id: part.id, on: 'beside', ...at, fixed: place !== undefined && !refused.includes(part.id) });
    ids.forEach((pin, i) => {
      const net = netOf(part.id, pin);
      seen(net);
      pins.set(net, [...(pins.get(net) ?? []), { part: part.id, pin, x: at.x - dx + (i - (ids.length - 1) / 2) * PITCH }]);
    });
  };
  // Those the user laid somewhere come first, so the others can keep clear of them.
  const chosen = (part: Part): boolean => circuit.bench.has(part.id);
  for (const { part, def, body } of [...beside.filter((b) => chosen(b.part)), ...beside.filter((b) => !chosen(b.part))]) lay(part, body, def.pins.map((pin) => pin.id));
  const known = (net: number): 'rail' | boolean => (railOf(net) ? 'rail' : (table.strips.get(net)?.length ?? 0) > 0 || pins.has(net));

  const put = (item: Item, shape: Shape, at: Hole, fixed: boolean): void => {
    const legs = legHoles(item.body, at, shape.turn) ?? [];
    legs.forEach((leg, i) => table.putLeg(leg.hole, item.nets[i] ?? -1));
    table.bodies.push({ ...rectAt(shape, at.board, at.col, stepOf(at.row)), part: item.part.id });
    table.boards = Math.max(table.boards, at.board + 1);
    stands.set(item.part.id, { id: item.part.id, on: 'board', at, turn: shape.turn, legs, fixed });
    // The legs of one pin on both sides of the gap join the two strips: no wire is needed between them.
    legs.forEach((leg, i) => {
      const twin = legs.findIndex((other, j) => j < i && other.pin === leg.pin && (stepOf(other.hole.row) < 5) !== (stepOf(leg.hole.row) < 5));
      const other = legs[twin];
      if (!other) return;
      const strip = (hole: Hole): Strip => ({ board: hole.board, col: hole.col, far: stepOf(hole.row) >= 5 });
      const net = item.nets[i] ?? -1;
      bridges.set(net, [...(bridges.get(net) ?? []), [strip(other.hole), strip(leg.hole)]]);
    });
  };

  const free: Item[] = [];
  for (const item of onBoard) {
    const place = circuit.bench.get(item.part.id);
    const shape = place && 'board' in place ? shapeOf(item.body, place.turn, item.room) : null;
    if (place && shape && 'board' in place && costAt(table, item, shape, place.board, place.col, stepOf(place.row), known, false) === 0) {
      put(item, shape, { board: place.board, col: place.col, row: place.row }, true);
    } else free.push(item);
  }
  for (const item of free) {
    const place = circuit.bench.get(item.part.id);
    const found = findPlace(table, item, known);
    // A part whose own body would cover the holes its wires need (a wide board) cannot be wired on a breadboard:
    // it lies beside it and is joined from its pins, as one does with jumper wires that have a socket at one end.
    if (found && found.cost >= NO_ROOM) lay(item.part, item.body, [...new Set(item.body.legs.map((leg) => leg.pin))]);
    else if (found) {
      if (place) refused.push(item.part.id);
      put(item, found.shape, found.at, false);
    } else homeless.push(item.part.id);
  }
  for (const item of onBoard) if (stands.has(item.part.id)) item.nets.forEach(seen);

  const toJoin = order.map((net): NetToJoin => ({ net, rail: railOf(net), pins: pins.get(net) ?? [], bridges: bridges.get(net) ?? [] }));
  const { jumpers, open } = wireUp(table, toJoin);
  return { boards: table.boards, stands, jumpers, refused, homeless, open, under: [...table.under], tooBig: 0 };
}
