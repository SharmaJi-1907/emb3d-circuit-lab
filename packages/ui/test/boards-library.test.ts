// The Library without a browser: what is in its list, how a chip's pins are counted and drawn, where the names stand,
// and which way the words on a board run.
import { BOARDS, boardOf } from '@anu/boards';
import type { PartDef, Solid } from '@anu/contract';
import { defOf, PARTS } from '@anu/parts';
import { Box3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { hasTwoRows, itemsOf, keyFacts, pinNumbers, sectionOf } from '../src/boards/items.ts';
import { layLabels, type LabelAsk } from '../src/boards/labels.ts';
import { COLOUR_NAMES, makeLook, type Palette } from '../src/boards/look.ts';
import { build3d } from '../src/boards/model3d.ts';
import { paintMarking, paintTop } from '../src/boards/paint.ts';
import { pinoutOf } from '../src/boards/pinout.ts';
import { filterCounts, PART_FILTERS, pinLine } from '../src/boards/pins.ts';
import { hasPack, languagesOf, LEVEL, useOf } from '../src/boards/sheet.ts';
import { shortUses } from '../src/boards/side-names.ts';
import { freeSpot, hit, labelBox, labelSpots, MIN_ROOM, nameTurn, pinShapes, printTurn, waysOut } from '../src/boards/shape.ts';

const items = itemsOf(BOARDS, PARTS);
const item = (id: string) => items.find((i) => i.id === id)!;
const and = defOf('74hc08')!;
const palette = Object.fromEntries(COLOUR_NAMES.map((name) => [name, '#808080'])) as Palette;

describe('what the Library lists', () => {
  it('has every board once, and every part that has a body, and nothing else', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const board of BOARDS) expect(item(board.id).board).toBe(board);
    const parts = PARTS.filter((p) => p.body && !BOARDS.some((b) => b.id === p.board));
    expect(items.filter((i) => !i.board).map((i) => i.id).sort()).toEqual(parts.map((p) => p.type).sort());
    // A ground sign exists in the drawing only.
    expect(item('ground')).toBeUndefined();
  });

  it('puts each thing where people look for it', () => {
    const group = (id: string): string => item(id).group;
    expect(group('uno')).toBe('arduino');
    expect(group('esp32-devkit-v1')).toBe('esp');
    expect(group('74hc08')).toBe('logic');
    expect(group('555')).toBe('timers');
    expect(group('lm358')).toBe('amplifiers');
    expect(group('7805')).toBe('regulators');
    expect(sectionOf(item('resistor').group)).toBe('basic');
  });

  it('knows which part of the circuit stands for a board', () => {
    expect(item('uno').def?.type).toBe('arduino-uno');
    expect(item('nano').def?.type).toBe('arduino-nano');
  });

  it('takes the facts people ask for first to the top, cut to one sentence', () => {
    const key = keyFacts(item('uno').facts);
    expect(key.length).toBe(4);
    expect(key[0]?.name).toBe('Supply');
    expect(key).toContainEqual({ name: 'Current of one pin', value: '20 mA at most' });
    expect(keyFacts([])).toEqual([]);
  });
});

describe('the pins of a chip', () => {
  it('are counted down one side and up the other, from where its legs are', () => {
    const numbers = pinNumbers(and);
    expect(numbers.size).toBe(14);
    expect([numbers.get('1a'), numbers.get('gnd'), numbers.get('3y'), numbers.get('vcc')]).toEqual([1, 7, 8, 14]);
    expect(item('74hc08').pins.map((p) => p.number)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    // The name in the table is the name alone: its number and its note have their own columns.
    expect(item('74hc08').pins[0]).toMatchObject({ id: '1a', name: '1A', kind: 'input' });
    expect(pinLine(item('74hc08').pins[13]!)).toMatch(/^Pin 14, VCC: power\. /);
  });

  it('agree with the numbers in the names of the data', () => {
    const chips = PARTS.filter((p) => p.body?.shape === 'dip');
    expect(chips.length).toBeGreaterThan(5);
    for (const def of chips) {
      const numbers = pinNumbers(def);
      for (const pin of def.pins) {
        const printed = /^(\d+): /.exec(pin.name)?.[1];
        if (printed !== undefined) expect(numbers.get(pin.id), `${def.type} ${pin.id}`).toBe(Number(printed));
      }
    }
  });

  it('are found by what they are for', () => {
    expect(filterCounts(item('74hc08'), PART_FILTERS)).toEqual({ all: 14, power: 1, ground: 1, input: 8, output: 4 });
  });

  it('are drawn as in the data sheet: pin 1 at the upper left, the last one opposite', () => {
    const drawing = pinoutOf(and, item('74hc08').pins)!;
    expect(drawing.notch).toBe(true);
    const leg = (id: string) => drawing.legs.find((l) => l.pin.id === id)!;
    expect(leg('1a').out).toBe('left');
    expect(leg('vcc').out).toBe('right');
    expect(leg('1a').y).toBe(leg('vcc').y);
    expect(leg('gnd').y).toBeGreaterThan(leg('1a').y);
    expect(leg('gnd').y).toBe(leg('3y').y);
    expect(drawing.body.high).toBeGreaterThan(drawing.body.wide);
    for (const l of drawing.legs) expect(Math.abs(l.x)).toBeGreaterThan(drawing.body.wide / 2);
  });
});

describe('the 3D model of a part', () => {
  const look = makeLook(palette, false);

  it.each(PARTS.filter((p) => p.body && p.board === undefined).map((p) => [p.type, p] as const))('%s: has every pin where the pointer finds it, and stands in the middle', (type) => {
    const model = build3d(item(type), look, 'green', 1)!;
    expect(new Set(model.pins.map((p) => p.id))).toEqual(new Set(item(type).pins.map((p) => p.id)));
    const box = new Box3().setFromObject(model.object);
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.1);
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.1);
    // From below nothing stands before the legs.
    for (const pin of model.pins) expect(hit(model.targets, [pin.top[0], -200, pin.top[2]], [0, 1, 0])?.pin, pin.id).toBeDefined();
    model.dispose();
  });

  it('shows a chip with its notch away from the viewer: pin 1 far left, the last one far right', () => {
    const model = build3d(item('74hc08'), look, 'green', 1)!;
    const at = (id: string) => model.pins.find((p) => p.id === id)!;
    expect(at('1a').top[0]).toBeLessThan(0);
    expect(at('1a').top[2]).toBeLessThan(0);
    expect(at('vcc').top[0]).toBeGreaterThan(0);
    expect(at('vcc').top[2]).toBeCloseTo(at('1a').top[2], 6);
    expect(at('gnd').top[2]).toBeGreaterThan(0);
    // Its names stand at the sides, away from the case.
    expect(at('1a').out[0]).toBeLessThan(0);
    expect(at('vcc').out[0]).toBeGreaterThan(0);
  });
});

describe('the names round a model', () => {
  const ask = (id: string, x: number, y: number, out: readonly [number, number] = [1, 0]): LabelAsk => ({ id, x, y, out, size: [40, 16] });

  it('never lie on one another, and go further out when they would', () => {
    const places = layLabels([ask('a', 200, 100), ask('b', 200, 106), ask('c', 200, 112)], [600, 400]);
    expect(places.every(Boolean)).toBe(true);
    for (const [i, a] of places.entries())
      for (const b of places.slice(i + 1)) expect(a!.left < b!.left + 40 && b!.left < a!.left + 40 && a!.top < b!.top + 16 && b!.top < a!.top + 16).toBe(false);
    // The first keeps the nearest place, on its pin's own height.
    expect(places[0]).toEqual({ left: 216, top: 92 });
    expect(places[1]!.left).toBeGreaterThan(places[0]!.left);
  });

  it('stay in the picture, or are left out', () => {
    expect(layLabels([ask('a', 590, 100)], [600, 400])).toEqual([null]);
    expect(layLabels([ask('a', 5, 100, [-1, 0])], [600, 400])).toEqual([null]);
  });

  it('go to the sides of two legs or two rows, and before a single row', () => {
    expect(waysOut([[-5, 0, 0], [5, 0, 0]], [0, 0, 0])).toEqual([[-1, 0, 0], [1, 0, 0]]);
    expect(waysOut([[-2.5, 0, 0], [0, 0, 0], [2.5, 0, 0]], [0, 0, 0])).toEqual([[0, 0, 1], [0, 0, 1], [0, 0, 1]]);
  });
});

// D117. Looked up on photos: commons.wikimedia.org, Arduino_Uno_006.jpg and Arduino_Nano.jpg.
// Our boards have the USB socket at the top; on the photo of the Uno it is at the left, where the board's name is upright.
describe('which way the words on a board run', () => {
  it.each(BOARDS)('$id: no printed name of a pin lies over another', (board) => {
    const names = labelSpots(board).filter((spot) => spot.room >= MIN_ROOM).map((spot) => ({ pin: spot.pin, box: labelBox(spot) }));
    const over = names.flatMap((a, i) => names.slice(i + 1).filter((b) => a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3]).map((b) => `${a.pin} and ${b.pin}`));
    expect(over).toEqual([]);
  });
  const chipOf = (id: string): Solid => boardOf(id)!.solids.find((s) => s.text !== undefined && /^ATmega328P/i.test(s.name ?? ''))!;

  it('has the name of the Uno running away from the USB socket, as on the real board', () => {
    const spot = freeSpot(boardOf('uno')!)!;
    expect(nameTurn(spot)).toBe(90);
    // A wide free spot has a level name.
    expect(nameTurn([0, 0, 20, 5])).toBe(0);
  });

  it('has the marking of the chip the other way round on the real Uno, and turned on the Nano', () => {
    expect(printTurn(chipOf('uno'))).toBe(270);
    expect(printTurn(chipOf('nano'))).toBe(225);
  });

  it('is painted that way: names and markings of the Uno, the Nano and the ESP32 stand as on photos of the real boards', () => {
    // A canvas that only remembers how far it is turned when each word is painted.
    const words = new Map<string, number>();
    const pen = (): object => {
      let turn = 0;
      const kept: number[] = [];
      const does: Record<string, unknown> = {
        save: () => kept.push(turn),
        restore: () => (turn = kept.pop() ?? 0),
        rotate: (by: number) => (turn += (by * 180) / Math.PI),
        measureText: (text: string) => ({ width: text.length }),
        fillText: (text: string) => words.set(text, Math.round(turn)),
      };
      return new Proxy(does, { get: (all, key) => all[key as string] ?? (() => {}), set: () => true });
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: pen }) });
    /** How far the words are turned on the board, clockwise seen from above. The marking of a chip turns with the chip. */
    const painted = (id: string): [name: number | undefined, marking: number] => {
      const board = boardOf(id)!;
      words.clear();
      paintTop(board, pinShapes(board), palette, '#000', '#fff');
      const name = words.get(board.name);
      const solid = board.solids.find((s) => s.text !== undefined && 'box' in s) as Solid & { readonly box: readonly [number, number] };
      paintMarking(solid, solid.text!, '#fff');
      return [name, (words.get(solid.text!)! + (solid.angle ?? 0) + 360) % 360];
    };
    try {
      expect(painted('uno')).toEqual([90, 270]);
      expect(painted('nano')).toEqual([0, 225]);
      expect(painted('esp32-devkit-v1')).toEqual([0, 0]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('follows the longer side, downwards, when the data says nothing', () => {
    const solid = { at: [0, 0], height: 1, material: 'chip', text: 'X' } as const;
    expect(printTurn({ ...solid, box: [10, 4] })).toBe(0);
    expect(printTurn({ ...solid, box: [4, 10] })).toBe(90);
    expect(printTurn({ ...solid, box: [5, 5], angle: 45 })).toBe(45);
  });
});

describe('the logic tables', () => {
  it('use no sign that is not explained under them, and have a cell for every column', () => {
    const tables = PARTS.filter((def) => def.logic);
    expect(tables.length).toBeGreaterThan(10);
    for (const { type, logic } of tables)
      for (const cells of logic!.rows) {
        expect(cells, type).toHaveLength(logic!.inputs.length + logic!.outputs.length);
        for (const cell of cells) expect(LEVEL, `${type}: ${cell}`).toHaveProperty([cell]);
      }
  });
});

describe('the languages of a board', () => {
  const said = (id: string) => languagesOf(items.find((item) => item.id === id)!);
  it('are those the Code screen offers for it', () => {
    expect(said('uno')?.all).toBe('It can be programmed in Arduino C++, C++, C or Assembly.');
    expect(said('pico')?.all).toBe('It can be programmed in Arduino C++, MicroPython or C++.');
    expect(said('resistor')).toBeUndefined();
    expect(said('esp32-c3-devkitm-1')?.all).toBe('It can be programmed in Arduino C++, MicroPython or C++.');
  });
  it('and a board that Anu has no pack for says so', () => {
    const none = 'Anu has no pack for this board yet, so it cannot build Arduino or C++ programs for a real one.';
    expect(said('teensy40')).toMatchObject({ all: none, real: false });
    expect(said('microbit-v2')).toMatchObject({ all: none, real: false });
    expect(BOARDS.filter((b) => !hasPack(b.build)).map((b) => b.id)).toEqual(['uno-r4-minima', 'picow', 'pico2', 'pico2w', 'xiao-rp2040', 'teensy40', 'microbit-v2']);
    expect(said('picow')).toMatchObject({ all: `It can be programmed in MicroPython. ${none}`, real: true });
    for (const board of BOARDS) expect(said(board.id)?.all, board.id).toMatch(/^(It can be programmed in |Anu has no pack)/);
  });
  it('and the packs are those of the catalogue that fetches them', async () => {
    const catalogue = '../../build/src/catalogue.ts';
    const { KNOWN } = (await import(/* @vite-ignore */ catalogue)) as { KNOWN: readonly { id: string }[] };
    expect(KNOWN.length).toBeGreaterThan(3);
    for (const { id } of KNOWN) expect(hasPack(`${id}:any`), id).toBe(true);
    const groups = [...new Set(BOARDS.map((b) => b.build.split(':').slice(0, 2).join(':')))];
    for (const id of groups) expect(hasPack(`${id}:any`), id).toBe(KNOWN.some((pack) => pack.id === id));
  });
  it('and a board says what it can do inside Anu: run programs, be wired, or only be looked at', () => {
    const use = (id: string) => useOf(items.find((item) => item.id === id)!)?.name;
    expect([use('uno'), use('picow'), use('microbit-v2'), use('resistor')]).toEqual(['Runs programs', 'Wiring only', 'Information only', undefined]);
  });
  it('and it says which of them run inside Anu', () => {
    expect(said('uno')?.inside).toBe('Programs run on this board inside Anu.');
    expect(said('esp32-devkit-v1')?.inside).toBe('Programs in MicroPython run on this board inside Anu. The other languages need a real board.');
    // Never empty for a board that is said to run programs, and always empty for one that does not.
    for (const board of BOARDS) expect(said(board.id)?.inside !== '', board.id).toBe(board.virtual === 'program');
  });
});

describe('what stands beside a pin on the flat drawing of a board', () => {
  const uses = (board: string, pin: string): string[] => shortUses(boardOf(board)!.pins.find((p) => p.id === pin)!);

  it('is what people look for, in the letters they know it by', () => {
    expect(uses('uno', 'd11')).toEqual(['PWM', 'MOSI']);
    expect(uses('uno', 'a4')).toEqual(['ADC4', 'SDA']);
    expect(uses('uno', 'gnd1')).toEqual([]);
    // Its own name is not said twice.
    expect(uses('uno', 'sda')).toEqual(['ADC4']);
  });
});

it('a case with two rows needs both', () => {
  const button: PartDef = defOf('push-button')!;
  expect(hasTwoRows(button)).toBe(false);
  expect(hasTwoRows(and)).toBe(true);
});
