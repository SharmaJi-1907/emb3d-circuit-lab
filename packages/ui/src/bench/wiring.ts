// The jumper wires of a layout: once every part stands, each net of the schematic is joined on the breadboard.
// Ground and the supply go through the rails; every other net is a chain of wires from strip to strip.
import type { PartId } from '@anu/contract';
import { COLS, holeKey, PITCH, type Rail } from './board.ts';
import { isHoleEnd, WIRE_COLOURS, type Jumper, type WireColour, type WireEnd } from './plan.ts';
import type { Strip, Table } from './table.ts';

/** A pin of a part that lies beside the breadboard. `x`: about where it is, so its wire goes to a hole near it. */
export interface TablePin {
  readonly part: PartId;
  readonly pin: string;
  readonly x: number;
}

export interface NetToJoin {
  readonly net: number;
  /** Through the minus rails, the plus rails, or from strip to strip. */
  readonly rail: '-' | '+' | null;
  readonly pins: readonly TablePin[];
  /** Strips that a part itself joins: the two sides of a push button. */
  readonly bridges: readonly (readonly [Strip, Strip])[];
}

export interface Wired {
  readonly jumpers: Jumper[];
  /** Nets for which a wire found no free hole. */
  readonly open: number[];
}

const stripKey = (s: Strip): string => `${s.board}:${s.col}:${s.far ? 'f' : 'n'}`;
const endKey = (end: WireEnd): string => (isHoleEnd(end) ? holeKey(end) : `${end.part}.${end.pin}`);
const colNear = (x: number): number => Math.min(COLS, Math.max(1, Math.round(x / PITCH + (COLS + 1) / 2)));
/** Along the near side to the right and back along the far side, so a chain crosses the gap once. */
const round = (a: Strip, b: Strip): number => a.board - b.board || Number(a.far) - Number(b.far) || (a.far ? b.col - a.col : a.col - b.col);
/** Where two rails are joined to each other: at the left end, where no part stands. */
const LINK_COL = 3;

export function wireUp(table: Table, nets: readonly NetToJoin[]): Wired {
  const jumpers: Jumper[] = [];
  const open: number[] = [];
  let signals = 0;
  for (const { net, rail, pins, bridges } of nets) {
    const strips = [...(table.strips.get(net) ?? [])].sort(round);
    if (strips.length + pins.length < 2) continue;
    const colour: WireColour = rail === '-' ? 'black' : rail === '+' ? 'red' : (WIRE_COLOURS[2 + (signals++ % (WIRE_COLOURS.length - 2))] ?? 'yellow');
    let whole = true;
    const add = (a: WireEnd | null, b: WireEnd | null): boolean => {
      if (a && b) jumpers.push({ id: `${endKey(a)}~${endKey(b)}`, net, a, b, colour });
      else whole = false;
      return a !== null && b !== null;
    };
    const group = new Map(strips.map((s) => [stripKey(s), stripKey(s)]));
    const top = (key: string): string => {
      let at = key;
      while (group.get(at) !== at && group.has(at)) at = group.get(at) ?? at;
      return at;
    };
    const join = (a: Strip, b: Strip): void => void group.set(top(stripKey(a)), top(stripKey(b)));
    for (const [a, b] of bridges) join(a, b);

    if (rail) {
      const used = new Map<string, { board: number; rail: Rail }>();
      const railOf = (board: number, far: boolean): Rail => {
        const name = `${far ? 'f' : 'n'}${rail}` as Rail;
        used.set(`${board}${far ? 'f' : 'n'}`, { board, rail: name });
        return name;
      };
      const onRail = new Set<string>();
      for (const strip of strips) {
        if (onRail.has(top(stripKey(strip)))) continue;
        const from = table.wireHole(strip);
        if (add(from, from && table.railHole(strip.board, railOf(strip.board, strip.far), strip.col))) onRail.add(top(stripKey(strip)));
      }
      for (const pin of pins) add({ part: pin.part, pin: pin.pin }, table.railHole(0, railOf(0, false), colNear(pin.x)));
      const rails = [...used].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, r]) => r);
      rails.forEach((r, i) => {
        const before = rails[i - 1];
        if (before) add(table.railHole(before.board, before.rail, LINK_COL), table.railHole(r.board, r.rail, LINK_COL));
      });
    } else if (strips.length === 0 && pins.length === 2) {
      const [a, b] = pins as readonly [TablePin, TablePin];
      add({ part: a.part, pin: a.pin }, { part: b.part, pin: b.pin });
    } else {
      /** A wire between two strips, straight along a row when both have the same one free. */
      const link = (a: Strip, b: Strip): boolean => {
        const row = a.board === b.board && a.far === b.far ? table.clearSteps(a).find((s) => table.clearSteps(b).includes(s)) : undefined;
        const from = table.wireHole(a, row);
        join(a, b);
        return add(from, from && table.wireHole(b, row));
      };
      strips.forEach((strip, i) => {
        const before = strips[i - 1];
        if (before && top(stripKey(before)) !== top(stripKey(strip))) link(before, strip);
      });
      pins.forEach((pin, i) => {
        // The last free hole of a strip is kept for a wire to one more strip, while there are pins left to join.
        const need = i === pins.length - 1 ? 1 : 2;
        const col = colNear(pin.x);
        let to = strips.filter((s) => table.room(s) >= need).sort((a, b) => Math.abs(a.col - col) - Math.abs(b.col - col))[0];
        if (!to) {
          const more = table.spare(net, col);
          const last = strips.find((s) => table.room(s) > 0);
          if (more && (!last || link(last, more))) strips.push((to = more));
        }
        add({ part: pin.part, pin: pin.pin }, to ? table.wireHole(to) : null);
      });
    }
    if (!whole) open.push(net);
  }
  return { jumpers, open };
}
