// Every logic chip does what the function table of its data sheet says, worked out by the simulator with real voltages.
import type { LogicTable, PartDef } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Level = 'L' | 'H';
const LOGIC = PARTS.filter((def) => def.category === 'logic');
const known = (type: string): PartDef => {
  const def = PARTS.find((p) => p.type === type);
  if (!def) throw new Error(`No part ${type}`);
  return def;
};

/** One chip on 5 V. Each input is held by a supply of its own; each output has two resistors that pull it to the middle when it lets go. */
class Socket {
  private readonly levels = new Map<string, Level>();
  private readonly lab = new Lab();
  private readonly def: PartDef;
  private readonly outputs: readonly string[];
  constructor(def: PartDef, inputs = def.pins.filter((p) => p.role === 'input').map((p) => p.id)) {
    this.def = def;
    for (const id of inputs) this.levels.set(id, 'L');
    this.outputs = def.pins.filter((p) => (p.role === 'output' || p.role === 'both') && !this.levels.has(p.id)).map((p) => p.id);
  }
  set(levels: Readonly<Record<string, Level>>): this {
    for (const [id, level] of Object.entries(levels)) {
      if (!this.levels.has(id)) throw new Error(`${this.def.type} has no input ${id}`);
      this.levels.set(id, level);
    }
    const rows: Row[] = [
      ['V', 'battery', 'vcc 0', { volts: 5 }],
      ['G', 'ground', '0'],
      ['U', this.def.type, this.def.pins.map((p) => (p.role === 'ground' ? '0' : p.id)).join(' ')],
      ...[...this.levels].map(([id, level]): Row => [`I-${id}`, 'battery', `${id} 0`, { volts: level === 'H' ? 5 : 0 }]),
      ...this.outputs.flatMap((id): Row[] => [
        [`U-${id}`, 'resistor', `vcc ${id}`, { ohms: 100_000 }],
        [`D-${id}`, 'resistor', `${id} 0`, { ohms: 100_000 }],
      ]),
    ];
    this.lab.load(rows).run(0.02);
    return this;
  }
  /** A pulse on a clock input that is low. */
  pulse(id: string): this {
    return this.set({ [id]: 'H' }).set({ [id]: 'L' });
  }
  read(id: string): Level | 'Z' {
    const volts = this.lab.volts(id);
    return volts > 3.2 ? 'H' : volts < 1 ? 'L' : 'Z';
  }
  /** The bits at these pins as a number, the first worth 1. */
  number(...ids: readonly string[]): number {
    return ids.reduce((sum, id, i) => sum + (this.read(id) === 'H' ? 2 ** i : 0), 0);
  }
  get warnings(): string[] {
    return this.lab.warnings;
  }
}
const bits = (value: number, ...ids: readonly string[]): Record<string, Level> => Object.fromEntries(ids.map((id, i) => [id, (value >> i) & 1 ? 'H' : 'L']));

/** A name in a function table, for gate or bit number `n` of a chip that has several. */
function pinOf(def: PartDef, name: string, n: number): string {
  const short = { '/Q': 'qn', 'A/B': 's', 'BI/RBO': 'bi-rbo' }[name] ?? name.toLowerCase();
  const letter = name === name.toUpperCase() ? [`in-${short}`] : [];
  const id = [`${n}${short}`, ...letter, short].find((id) => def.pins.some((p) => p.id === id));
  if (id === undefined) throw new Error(`${def.type}: no pin for ${name}`);
  return id;
}
/** How many times the table applies: once for each gate or bit. */
const timesOf = (def: PartDef): number => Math.max(1, ...def.pins.map((p) => Number(/^(\d)[a-z]/.exec(p.id)?.[1] ?? 1)));

/** Every way to fill in the inputs that do not matter: all of them for up to three, and else all low, all high and mixed. */
function fillings(count: number): Level[][] {
  if (count > 3) return [0, 1, 2].map((way) => Array.from({ length: count }, (_, i): Level => (way === 1 || (way === 2 && i % 2 === 0) ? 'H' : 'L')));
  return Array.from({ length: 2 ** count }, (_, v) => Array.from({ length: count }, (_, i): Level => ((v >> i) & 1 ? 'H' : 'L')));
}
const isEdge = (cell: string): boolean => cell === '↑' || cell === '↓';
const opposite = (level: string): string => (level === 'H' ? 'L' : 'H');

/** Puts one row of the table on the inputs: the clock first, so that only an edge in the row is one. */
function apply(socket: Socket, pins: readonly string[], cells: readonly string[], fill: readonly Level[]): void {
  let used = 0;
  const levels = cells.map((cell): Level => (cell === 'X' ? fill[used++]! : cell === '↑' ? 'L' : cell === '↓' ? 'H' : (cell as Level)));
  const clock = pins.findIndex((id) => /clk$/.test(id));
  if (clock >= 0) socket.set({ [pins[clock]!]: levels[clock]! });
  socket.set(Object.fromEntries(pins.map((id, i) => [id, levels[i]!])));
  const edge = cells.findIndex(isEdge);
  if (edge >= 0) socket.set({ [pins[edge]!]: cells[edge] === '↑' ? 'H' : 'L' });
}

function follows(def: PartDef, table: LogicTable, n: number): void {
  const socket = new Socket(def, def.pins.filter((p) => p.role === 'input' || table.inputs.some((name) => pinOf(def, name, n) === p.id)).map((p) => p.id));
  if (def.type === '74ls173') socket.set({ m: 'L', n: 'L' });
  const pins = table.inputs.map((name) => pinOf(def, name, n));
  const outs = table.outputs.map((name) => pinOf(def, name, n));
  const width = pins.length;
  for (const row of table.rows) {
    const [cells, wanted] = [row.slice(0, width), row.slice(width)];
    // "As before" is tried with both values.
    const before = wanted.some((w) => w.endsWith('Q0')) ? ['L', 'H'] : [null];
    for (const old of before)
      for (const fill of fillings(cells.filter((c) => c === 'X').length)) {
        if (old !== null) {
          const maker = table.rows.find((r) => r[width] === old && (r.length === width + 1 || r[width + 1] === opposite(old)));
          if (!maker) throw new Error(`${def.type}: no row makes Q ${old}`);
          apply(socket, pins, maker.slice(0, width), maker.map((): Level => 'L'));
        }
        apply(socket, pins, cells, fill);
        const should = wanted.map((w) => (w === 'Q0' ? old : w === '/Q0' ? opposite(old!) : w));
        expect(outs.map((id) => socket.read(id)), `${def.type}, number ${n}: ${row.join(' ')} with ${fill.join('')} after ${old}`).toEqual(should);
      }
  }
}

describe('the function table of the data sheet', () => {
  const cases = LOGIC.flatMap((def) => (def.logic ? Array.from({ length: timesOf(def) }, (_, i) => [def.type, i + 1, def, def.logic!] as const) : []));
  it('is there for most chips, and well formed', () => {
    expect(cases.length).toBeGreaterThan(80);
    for (const [type, , , table] of cases) for (const row of table.rows) expect(row.length, type).toBe(table.inputs.length + table.outputs.length);
  });
  it.each(cases)('%s follows it, gate or bit %i', (_, n, def, table) => follows(def, table, n));
});

describe('chips without a function table', () => {
  it.each(['74hc161', '74ls161'])('%s counts to 15 and starts again, holds, loads and clears', (type) => {
    const chip = new Socket(known(type));
    const count = (): number => chip.number('qa', 'qb', 'qc', 'qd');
    chip.set({ clr: 'L' }).set({ clr: 'H', load: 'H', enp: 'H', ent: 'H' });
    for (let n = 0; n < 17; n++) {
      expect(count()).toBe(n % 16);
      expect(chip.read('rco')).toBe(n % 16 === 15 ? 'H' : 'L');
      chip.pulse('clk');
    }
    expect(count()).toBe(1);
    chip.set({ enp: 'L' }).pulse('clk');
    expect(count()).toBe(1);
    chip.set({ load: 'L', ...bits(11, 'a', 'b', 'c', 'd') });
    expect(count()).toBe(1);
    chip.pulse('clk');
    expect(count()).toBe(11);
    chip.set({ clr: 'L' });
    expect(count()).toBe(0);
  });

  it.each(['74hc193', '74ls193'])('%s counts up and down, and tells the next counter', (type) => {
    const chip = new Socket(known(type));
    const count = (): number => chip.number('qa', 'qb', 'qc', 'qd');
    chip.set({ up: 'H', down: 'H', clr: 'H', load: 'H' }).set({ clr: 'L' });
    expect(count()).toBe(0);
    chip.set({ down: 'L' });
    expect(chip.read('bo')).toBe('L');
    chip.set({ down: 'H' });
    expect([count(), chip.read('bo')]).toEqual([15, 'H']);
    chip.set({ up: 'L' });
    expect(chip.read('co')).toBe('L');
    chip.set({ up: 'H' });
    expect([count(), chip.read('co')]).toEqual([0, 'H']);
    chip.set({ load: 'L', ...bits(6, 'a', 'b', 'c', 'd') });
    expect(count()).toBe(6);
    chip.set({ load: 'H' }).set({ up: 'L' }).set({ up: 'H' });
    expect(count()).toBe(7);
  });

  it('74hc595 shows a byte only after its latch clock, and lets go when it is off', () => {
    const chip = new Socket(known('74hc595')).set({ srclr: 'H', oe: 'L' });
    const outs = ['qa', 'qb', 'qc', 'qd', 'qe', 'qf', 'qg', 'qh'];
    const send = (value: number): void => {
      for (let i = 7; i >= 0; i--) chip.set({ ser: (value >> i) & 1 ? 'H' : 'L' }).pulse('srclk');
    };
    send(0b10110001);
    chip.pulse('rclk');
    expect(chip.number(...outs)).toBe(0b10110001);
    send(0b01001110);
    expect(chip.number(...outs)).toBe(0b10110001);
    // The first bit of the byte before it has reached the pin for the next chip.
    expect(chip.read("qh'")).toBe('L');
    chip.pulse('rclk');
    expect(chip.number(...outs)).toBe(0b01001110);
    chip.set({ oe: 'H' });
    expect(outs.map((id) => chip.read(id))).toEqual(outs.map(() => 'Z'));
    chip.set({ oe: 'L', srclr: 'L' }).pulse('rclk');
    expect(chip.number(...outs)).toBe(0);
  });

  it('74hc165 gives out the eight inputs, H first', () => {
    const chip = new Socket(known('74hc165'));
    const value = 0b11001010;
    chip.set({ 'sh-ld': 'L', inh: 'L', clk: 'L', ...bits(value, 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h') }).set({ 'sh-ld': 'H' });
    for (let i = 7; i >= 0; i--) {
      const bit = (value >> i) & 1 ? 'H' : 'L';
      expect([chip.read('qh'), chip.read('qhn')]).toEqual([bit, opposite(bit)]);
      // Stopped, and let go again, only where the data sheet allows it: INH goes high while CLK is high.
      chip.set({ clk: 'H' });
      const next = chip.read('qh');
      chip.set({ inh: 'H' }).set({ clk: 'L' }).pulse('clk');
      expect(chip.read('qh'), 'the clock is stopped').toBe(next);
      chip.set({ inh: 'L' });
    }
  });

  it.each(['74hc245', '74ls245'])('%s copies one way, the other way, or not at all', (type) => {
    const def = known(type);
    const [a, b] = ['a', 'b'].map((side) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${side}${n}`)) as [string[], string[]];
    for (const [from, to, dir] of [[a, b, 'H'], [b, a, 'L']] as const) {
      const chip = new Socket(def, ['dir', 'oe', ...from]);
      for (const value of [0x00, 0xff, 0xa6, 0x59]) {
        chip.set({ dir, oe: 'L', ...bits(value, ...from) });
        expect(chip.number(...to)).toBe(value);
      }
      chip.set({ oe: 'H' });
      expect(to.map((id) => chip.read(id))).toEqual(to.map(() => 'Z'));
    }
  });

  it('74ls283 adds every two numbers, with and without a carry', () => {
    const chip = new Socket(known('74ls283'));
    for (let a = 0; a < 16; a++)
      for (let b = 0; b < 16; b++) {
        const carry = (a ^ b) & 1;
        chip.set({ ...bits(a, 'a1', 'a2', 'a3', 'a4'), ...bits(b, 'b1', 'b2', 'b3', 'b4'), ...bits(carry, 'c0') });
        expect(chip.number('s1', 's2', 's3', 's4', 'c4'), `${a} + ${b} + ${carry}`).toBe(a + b + carry);
      }
  });

  it('74ls47 hides a zero when it is told to, and says so to the next digit', () => {
    const chip = new Socket(known('74ls47'));
    chip.set({ lt: 'H', rbi: 'L', ...bits(0, 'in-a', 'in-b', 'in-c', 'in-d') });
    expect([chip.read('a'), chip.read('bi-rbo')]).toEqual(['Z', 'L']);
    chip.set(bits(2, 'in-a', 'in-b', 'in-c', 'in-d'));
    expect(chip.read('a')).toBe('L');
  });

  it('every logic chip has a table or a test of its own here', () => {
    const own = ['74hc161', '74ls161', '74hc193', '74ls193', '74hc595', '74hc165', '74hc245', '74ls245', '74ls283'];
    expect(LOGIC.filter((def) => !def.logic).map((def) => def.type).sort()).toEqual(own.sort());
  });
});

describe('a Schmitt trigger', () => {
  it.each(['74hc14', '74ls14'])('%s switches at a higher voltage on the way up than on the way down', (type) => {
    const lab = new Lab();
    const nets = known(type).pins.map((p) => (p.id === '1a' ? 'in' : p.id === '1y' ? 'out' : p.role === 'ground' || p.role === 'input' ? '0' : p.role === 'power' ? 'vcc' : '-')).join(' ');
    const at = (volts: number): boolean => {
      lab.load([['V', 'battery', 'vcc 0', { volts: 5 }], ['G', 'ground', '0'], ['IN', 'battery', 'in 0', { volts }], ['U', type, nets], ['R', 'resistor', 'out 0', { ohms: 1e6 }]]).run(0.02);
      return lab.volts('out') > 2.5;
    };
    const steps = Array.from({ length: 51 }, (_, i) => i / 10);
    const up = steps.find((v) => !at(v))!;
    const down = [...steps].reverse().find((v) => at(v))!;
    expect(up - down).toBeGreaterThan(0.5);
  });
});
