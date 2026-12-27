// What is where on the breadboards while a layout is worked out: which holes are taken, which net each strip of metal
// carries, and where bodies stand. Holes and strips are numbers here, because finding a place asks thousands of times.
import { COLS, PITCH, RAIL_COLS, RAILS, rowAt, stepOf, type Hole, type Rail } from './board.ts';

export interface Rect {
  readonly board: number;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** A strip of five holes: a column on the near or the far side of the gap. */
export interface Strip {
  readonly board: number;
  readonly col: number;
  readonly far: boolean;
}

/** A strip keeps two of its five holes for jumper wires: one to each neighbour in its net. */
export const MAX_LEGS = 3;
const NEAR: readonly number[] = [0, 1, 2, 3, 4];
const FAR: readonly number[] = [11, 10, 9, 8, 7];

const holeId = (board: number, col: number, step: number): number => (board * 64 + col) * 16 + step;
export const stripId = (board: number, col: number, step: number): number => (board * 64 + col) * 2 + (step < 5 ? 0 : 1);
const railStep = (rail: Rail): number => 12 + RAILS.indexOf(rail);
/** Where the rails are across the board, in steps from row a like the rows: before row a and after row j. */
const RAIL_AT: Readonly<Record<Rail, number>> = { 'n-': -3.4, 'n+': -2.4, 'f-': 13.4, 'f+': 14.4 };

export class Table {
  boards = 1;
  private readonly taken = new Set<number>();
  private readonly nets = new Map<number, number>();
  private readonly legs = new Map<number, number>();
  /** The strips of each net, in the order they were first used. */
  readonly strips = new Map<number, Strip[]>();
  readonly bodies: (Rect & { readonly part: string })[] = [];
  /** The parts under which a wire had to end, because nothing else was free there. */
  readonly under = new Set<string>();

  free(board: number, col: number, step: number): boolean {
    return !this.taken.has(holeId(board, col, step));
  }
  netOf(strip: number): number | undefined {
    return this.nets.get(strip);
  }
  legsIn(strip: number): number {
    return this.legs.get(strip) ?? 0;
  }

  /** Gives a strip to a net. False when it already carries one. */
  claim(strip: Strip, net: number): boolean {
    const id = stripId(strip.board, strip.col, strip.far ? 7 : 0);
    if (this.nets.has(id)) return false;
    this.nets.set(id, net);
    const list = this.strips.get(net);
    if (list) list.push(strip);
    else this.strips.set(net, [strip]);
    return true;
  }

  putLeg(hole: Hole, net: number): void {
    const step = stepOf(hole.row);
    const strip = stripId(hole.board, hole.col, step);
    this.taken.add(holeId(hole.board, hole.col, step));
    this.legs.set(strip, this.legsIn(strip) + 1);
    this.claim({ board: hole.board, col: hole.col, far: step >= 5 }, net);
  }

  /** Whether a body stands in this area of a board. */
  hits(board: number, x0: number, x1: number, z0: number, z1: number): boolean {
    for (const b of this.bodies) if (b.board === board && x0 < b.x1 && x1 > b.x0 && z0 < b.z1 && z1 > b.z0) return true;
    return false;
  }

  /** Whether a hole is under a body. `step` may lie between rows, for a rail. */
  covered(board: number, col: number, step: number): boolean {
    const [x, z] = [col * PITCH, step * PITCH];
    return this.bodies.some((b) => b.board === board && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
  }

  private bury(board: number, col: number, step: number): void {
    const [x, z] = [col * PITCH, step * PITCH];
    for (const b of this.bodies) if (b.board === board && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) this.under.add(b.part);
  }

  /** The rows of a strip where a wire can go: free, and not under a body. From the edge of the board inwards. */
  clearSteps(strip: Strip): number[] {
    return (strip.far ? FAR : NEAR).filter((s) => this.free(strip.board, strip.col, s) && !this.covered(strip.board, strip.col, s));
  }

  /** A free hole of a strip for a wire, taken at once: in row `step` if a wire can go there, else the first that is clear, and one under a body only when there is no other. */
  wireHole(strip: Strip, step?: number): Hole | null {
    const clear = this.clearSteps(strip);
    const found = step !== undefined && clear.includes(step) ? step : (clear[0] ?? (strip.far ? FAR : NEAR).find((s) => this.free(strip.board, strip.col, s)));
    if (found === undefined) return null;
    if (!clear.includes(found)) this.bury(strip.board, strip.col, found);
    this.taken.add(holeId(strip.board, strip.col, found));
    return { board: strip.board, col: strip.col, row: rowAt(found) ?? 'a' };
  }

  /** How many holes of a strip are still free for wires. */
  room(strip: Strip): number {
    return (strip.far ? FAR : NEAR).filter((s) => this.free(strip.board, strip.col, s)).length;
  }

  /** The free hole of a rail that is nearest to a column, taken at once. One under a body only when there is no other. */
  railHole(board: number, rail: Rail, col: number): Hole | null {
    const far = (c: number): number => Math.abs(c - col) + (this.covered(board, c, RAIL_AT[rail]) ? 1000 : 0);
    let best: number | undefined;
    for (const c of RAIL_COLS) {
      if (this.taken.has(holeId(board, c, railStep(rail)))) continue;
      if (best === undefined || far(c) < far(best)) best = c;
    }
    if (best === undefined) return null;
    this.bury(board, best, RAIL_AT[rail]);
    this.taken.add(holeId(board, best, railStep(rail)));
    return { board, col: best, row: rail };
  }

  /** A strip that nothing uses yet, as near to a column as can be: a place where wires meet that have no other. */
  spare(net: number, col: number): Strip | null {
    for (let board = 0; board < this.boards; board++) {
      for (let d = 0; d < COLS; d++) {
        for (const c of d ? [col + d, col - d] : [col]) {
          if (c < 1 || c > COLS) continue;
          for (const far of [false, true]) {
            const strip = { board, col: c, far };
            if ((far ? FAR : NEAR).every((s) => !this.covered(board, c, s)) && this.claim(strip, net)) return strip;
          }
        }
      }
    }
    return null;
  }
}
