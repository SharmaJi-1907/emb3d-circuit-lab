// Boards that only feed a circuit: what their supply pins give, on USB and without it.
import { BOARDS } from '@anu/boards';
import type { BoardDef, BoardPin } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standsOf, WIRING_DEVICES } from '../src/boards/wiring.ts';
import { deviceOf } from '../src/devices.ts';
import { Lab, near, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const row = (type: string, wires: Record<string, string>, usb?: boolean): Row => ['U', type, (defOf(type)?.pins ?? []).map((p) => wires[p.id] ?? '-').join(' '), usb === undefined ? {} : { usb }];
const firstGround = (type: string): string => defOf(type)?.pins.find((p) => p.role === 'ground')?.id ?? 'gnd1';
/** The pin with the 5 V of USB on each kind of board. */
const fiveOf = (type: string): string => ['vbus', 'vcc', '5v', 'vin'].find((id) => defOf(type)?.pins.some((p) => p.id === id)) ?? '5v';
const TYPES = Object.keys(WIRING_DEVICES);
const ON_USB = TYPES.filter((type) => defOf(type)?.props.length);

it('are all the boards that are for wiring only, and none of them runs a program', () => {
  const said = (type: string): boolean => /wiring only/.test(defOf(type)?.about ?? '');
  expect(TYPES.length).toBeGreaterThan(15);
  for (const type of TYPES) expect([said(type), deviceOf(type)?.board], type).toEqual([true, undefined]);
});

describe.each(ON_USB)('%s', (type) => {
  it('feeds an LED from 3.3 V and holds its 5 V pin at 5 V on USB, and takes 5 V from elsewhere without', () => {
    const wires = { [firstGround(type)]: '0', '3v3': 'v3', [fiveOf(type)]: 'v5' };
    const load: Row[] = [['G', 'ground', '0'], ['R', 'resistor', 'v3 a', { ohms: 330 }], ['D', 'led', 'a 0']];
    const on = new Lab([row(type, wires), ...load]).run(0.3);
    near(on.volts('v5'), 5, 0.02);
    near(on.volts('v3'), 3.3, 0.03);
    // About 1.3 V at the resistor.
    expect(on.amps('R')).toBeGreaterThan(0.002);
    const off = new Lab([row(type, wires, false), ...load]).run(0.3);
    expect(Math.abs(off.amps('R'))).toBeLessThan(1e-6);
    // Without the cable it takes 5 V from elsewhere.
    const fed = new Lab([row(type, wires, false), ['B', 'battery', 'v5 0', { volts: 5 }], ...load]).run(0.3);
    near(fed.volts('v3'), 3.3, 0.03);
  });
});

it('every ground pin of a board is one piece of metal, and so is every 3.3 V pin', () => {
  const lab = new Lab([row('blue-pill', { gnd1: '0', gnd2: 'g', '3v3': 'a', '3v32': 'b' }), ['G', 'ground', '0'], ['R', 'resistor', 'b g', { ohms: 330 }]]).run(0.3);
  near(lab.volts('a'), 3.3, 0.03);
  near(lab.volts('b'), 3.3, 0.03);
  near(lab.amps('R'), 0.01, 0.03);
});

it('the Pro Mini has no USB: 9 V at RAW becomes 5 V at VCC', () => {
  const lab = new Lab([row('arduino-pro-mini', { [firstGround('arduino-pro-mini')]: '0', raw: 'in', vcc: 'out' }), ['B', 'battery', 'in 0', { volts: 9 }], ['G', 'ground', '0'], ['R', 'resistor', 'out 0', { ohms: 1000 }]]).run(0.3);
  near(lab.volts('out'), 5, 0.04);
});

describe('a voltage on a pin that the board does not stand', () => {
  /** What is said about the board with this many volts, through 1 kΩ, on a pin of it, or on several. */
  const said = (type: string, pins: string | readonly string[], volts: number, usb?: boolean): string[] =>
    new Lab([row(type, { [firstGround(type)]: '0', ...Object.fromEntries([pins].flat().map((pin) => [pin, 'in'])) }, usb), ['B', 'battery', volts < 0 ? '0 v' : 'v 0', { volts: Math.abs(volts) }], ['G', 'ground', '0'], ['R', 'resistor', 'v in', { ohms: 1000 }]])
      .run(0.05)
      .warnings.filter((w) => w.endsWith(' U'));
  const board = (type: string): BoardDef => BOARDS.find((b) => b.id === defOf(type)?.board)!;
  const signals = (type: string): readonly BoardPin[] => board(type).pins.filter((p) => ['digital', 'analog'].includes(p.kind) && defOf(type)!.pins.some((q) => q.id === p.id));
  const HIGH = ['arduino-leonardo', 'arduino-micro', 'arduino-uno-r4', 'arduino-pro-mini'];

  it('warns at 5 V on a Blue Pill pin that is not 5 V tolerant, and not on one that is', () => {
    expect(said('blue-pill', 'pa0', 5)).toEqual(['pin-over-3v3 U']);
    expect(said('blue-pill', 'pb5', 5)).toEqual(['pin-over-3v3 U']);
    expect(said('blue-pill', 'pb6', 5)).toEqual([]);
    expect(said('blue-pill', 'pb6', 9)).toEqual(['pin-over-3v3 U']);
    expect(said('blue-pill', 'pa0', 3.3)).toEqual([]);
  });

  it.each(HIGH)('never warns at 5 V on a pin of the %s, which works at 5 V, but at 9 V it does', (type) => {
    expect(said(type, signals(type).map((p) => p.id), 5)).toEqual([]);
    expect(said(type, 'd2', 9)).toEqual(['input-over-supply U']);
  });

  it.each(TYPES.filter((type) => !HIGH.includes(type)))('goes by the board data for every pin of the %s', (type) => {
    const ids = defOf(type)?.pins.map((p) => p.id) ?? [];
    const limits = new Map(standsOf(type)?.pins.map(({ pin, most }) => [ids[pin], most]));
    const pins = signals(type);
    expect(pins.length).toBeGreaterThan(5);
    for (const p of pins) expect(limits.get(p.id), p.id).toBe(Math.max(p.volts ?? NaN, 3.6));
    // In a circuit: 5 V on all pins that stand it, on the first and the last of those that do not, and 3.3 V on every pin.
    const [strong, weak] = [pins.filter((p) => (p.volts ?? 0) > 5), pins.filter((p) => (p.volts ?? 0) < 5)].map((some) => some.map((p) => p.id)) as [string[], string[]];
    if (strong.length) expect(said(type, strong, 5)).toEqual([]);
    for (const id of new Set([weak[0], weak.at(-1)])) if (id !== undefined) expect(said(type, id, 5), id).toEqual(['pin-over-3v3 U']);
    expect(said(type, pins.map((p) => p.id), 3.3)).toEqual([]);
  });

  it('warns at 5 V on the 3.3 V pin of a 3.3 V board, and at a voltage below ground', () => {
    expect(said('esp32-s3-devkitc-1', '3v3', 5, false)).toEqual(['pin-over-3v3 U']);
    expect(said('esp32-s3-devkitc-1', 'gpio4', -5)).toEqual(['input-over-supply U']);
  });

  it('says nothing about pins that nothing holds', () => {
    for (const type of TYPES) expect(new Lab([row(type, { [firstGround(type)]: '0' }), ['G', 'ground', '0']]).run(0.05).warnings.filter((w) => /over/.test(w)), type).toEqual([]);
  });
});
