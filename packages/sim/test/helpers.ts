import type { Frame, FromSim, Netlist, NetPart, PropValue, ToSim } from '@anu/contract';
import { METER_VALUES, pinOffsets } from '@anu/contract';
import { defOf } from '@anu/parts';
import { expect, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { Bench } from '../src/bench.ts';
import type { ReadAsset } from '../src/boards/assets.ts';
import { serve } from '../src/index.ts';
import type { Loaded } from '../src/program.ts';

type Props = Record<string, PropValue>;
export type Row = readonly [id: string, type: string, nets: string, props?: Props];
export type NamedNetlist = Netlist & { readonly names: ReadonlyMap<string, number> };

/** A netlist from rows such as ['R1', 'resistor', 'in out', { ohms: 220 }]. A pin on net `-` is joined to nothing. */
export function netlist(rows: readonly Row[], rev = 1): NamedNetlist {
  const names = new Map<string, number>();
  let loose = 0;
  const net = (name: string): number => {
    const key = name === '-' ? `-${loose++}` : name;
    if (!names.has(key)) names.set(key, names.size);
    return names.get(key)!;
  };
  const parts = rows.map(([id, type, nets, props]): NetPart => {
    const all: Props = {};
    for (const p of defOf(type)?.props ?? []) all[p.key] = p.default;
    return { id, type, props: { ...all, ...props }, nets: nets.split(' ').map(net) };
  });
  return { rev, netCount: names.size, parts, names };
}

/** Within `share` of the right value: 0.01 is 1 %. */
export function near(is: number, should: number, share: number): void {
  expect(Math.abs(is - should), `${is} should be ${should} ± ${100 * share} %`).toBeLessThanOrEqual(Math.abs(should) * share);
}

/** The biggest sum of currents at any net, amps. No current gets lost, so it should be 0. */
export function lost(list: Netlist, amps: ArrayLike<number>): number {
  const sums = new Float64Array(list.netCount);
  let at = 0;
  for (const p of list.parts) for (const n of p.nets) sums[n]! += amps[at++]!;
  return Math.max(0, ...sums.map(Math.abs));
}

/** The big files of the boards, as the desktop app reads them. */
export const readAsset: ReadAsset = (name) => readFile(new URL(`../assets/${name}`, import.meta.url));

/** The simulator with a window that draws every frame at once. With fake timers its time is exact. */
export class Lab {
  readonly heard: FromSim[] = [];
  readonly tell: (message: ToSim) => void;
  /** Whether the window says it has drawn its frames. */
  acks = true;
  private list = netlist([]);
  private rev = 0;

  constructor(circuit: readonly Row[] | NamedNetlist = [], readAsset: ReadAsset | null = null) {
    this.tell = serve((message) => {
      this.heard.push(message);
      if (message.type === 'frame' && this.acks) this.tell({ type: 'ack', seq: message.seq });
    }, readAsset);
    this.load(circuit);
  }

  load(circuit: readonly Row[] | NamedNetlist): this {
    this.list = 'names' in circuit ? { ...circuit, rev: ++this.rev } : netlist(circuit, ++this.rev);
    this.tell({ type: 'load', netlist: this.list });
    return this;
  }
  /** Runs for so many seconds of fake time, and goes on running. */
  run(seconds: number): this {
    this.tell({ type: 'run' });
    vi.advanceTimersByTime(1000 * seconds);
    return this;
  }
  get frames(): Frame[] {
    return this.heard.filter((m) => m.type === 'frame');
  }
  get frame(): Frame {
    return this.frames.at(-1)!;
  }
  net(name: string): number {
    return this.list.names.get(name)!;
  }
  volts(name: string): number {
    return this.frame.volts[this.net(name)]!;
  }
  /** Amps into a pin, by its number from 1. */
  amps(id: string, pin = 1): number {
    return this.frame.amps[pinOffsets(this.list).get(id)! + pin - 1]!;
  }
  glow(id: string): number {
    return this.frame.glow[this.list.parts.findIndex((p) => p.id === id)]!;
  }
  /** One number of what a multimeter would show for a part: `Meter.meanVolts` and the others. */
  meter(id: string, value: number): number {
    return this.frame.meters[METER_VALUES * this.list.parts.findIndex((p) => p.id === id) + value]!;
  }
  /** All that the program of a board has printed. */
  said(id: string): string {
    return this.heard.flatMap((m) => (m.type === 'serial-out' && m.part === id ? [m.text] : [])).join('');
  }
  /** The warnings of the last frame, each with its parts: 'too-hot R1 R2'. */
  get warnings(): string[] {
    return this.frame.warnings.map((w) => [w.code, ...w.parts].join(' '));
  }
  get lost(): number {
    return lost(this.list, this.frame.amps);
  }
}

/** One circuit without messages and frames, to look at it as finely as a test needs. */
export class Quick {
  readonly list: NamedNetlist;
  readonly bench: Bench;
  /** From rows, or from a netlist that a drawn circuit gave. `programs` is what each board runs: see `programOf`. */
  constructor(circuit: readonly Row[] | NamedNetlist, programs: ReadonlyMap<string, Loaded> = new Map()) {
    this.list = 'names' in circuit ? circuit : netlist(circuit);
    this.bench = new Bench(this.list, new Set(), null, programs);
  }
  run(seconds: number): this {
    this.bench.advance(seconds, Infinity);
    return this;
  }
  volts(name: string): number {
    return this.bench.volts(this.list.names.get(name)!);
  }
  amps(id: string, pin = 1): number {
    this.bench.read();
    this.bench.readJoined();
    return this.bench.amps[pinOffsets(this.list).get(id)! + pin - 1]!;
  }
  /** Runs on and looks `count` times on the way. */
  sample(seconds: number, count: number, look: () => number): { mean: number; top: number; bottom: number; all: number[] } {
    const all = Array.from({ length: count }, () => (this.run(seconds / count), look()));
    return { mean: all.reduce((a, b) => a + b, 0) / count, top: Math.max(...all), bottom: Math.min(...all), all };
  }
}
