// The boards as data: pins that cannot be in a wrong place, facts that all have a source, and the same pins as the parts of the circuit.
import type { BoardDef, BoardPin } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { describe, expect, it } from 'vitest';
import { boardOf, BOARDS, notesOf } from '../src/index.ts';

/** The step between the pins of a header. */
const PITCH = 2.54;
const NEAR = 0.005;

/** How many pins each board has, counted on the maker's own pinout. */
const PIN_COUNT: Readonly<Record<string, number>> = {
  uno: 32,
  nano: 30,
  mega: 86,
  leonardo: 32,
  micro: 34,
  'uno-r4-minima': 32,
  // 24 in the two rows, 6 for programming, 4 inside.
  'pro-mini': 34,
  'esp32-devkit-v1': 30,
  'esp32-s3-devkitc-1': 44,
  'esp32-c3-devkitm-1': 30,
  'nodemcu-v2': 30,
  'd1-mini': 16,
  'xiao-esp32c3': 14,
  // 40, and the three for debugging.
  pico: 43,
  picow: 43,
  pico2: 43,
  pico2w: 43,
  'xiao-rp2040': 14,
  // 28 in the two rows, 5 across the end, and VUSB.
  teensy40: 34,
  // 5 rings and 20 small strips.
  'microbit-v2': 25,
  // 40, and the four for debugging.
  bluepill: 44,
  blackpill: 44,
  // 32 on the Arduino header, 76 on the two morpho headers.
  'nucleo-f401re': 108,
};

/** Pins that are on the board but not on the part of the circuit, and why. */
const ONLY_ON_THE_BOARD: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  uno: {
    sda: 'the same chip pin as A4, which the part has',
    scl: 'the same chip pin as A5, which the part has',
    nc: 'joined to nothing',
  },
  nano: { reset2: 'the same pin as reset, which the part has' },
  mega: {
    sda: 'the same chip pin as 20, which the part has',
    scl: 'the same chip pin as 21, which the part has',
    nc: 'joined to nothing',
  },
  pico: { swclk: 'only for debugging', gnd8: 'only for debugging', swdio: 'only for debugging' },
};

/** Steps in a row of pins that are no whole number of 2.54 mm, as on the real board. */
const ODD_STEPS: Readonly<Record<string, readonly (readonly [from: string, to: string, mm: number])[]>> = {
  // The well-known gap of the Uno: 0.16 inch between pins 7 and 8.
  uno: [['d8', 'd7', 4.064]],
  mega: [['d8', 'd7', 4.064]],
  leonardo: [['d8', 'd7', 4.064]],
  'nucleo-f401re': [['d8', 'd7', 4.064]],
  'uno-r4-minima': [['d8', 'd7', 4.064]],
  // A4 to A7 stand inside the board, off the grid.
  'pro-mini': [['a4', 'a7', 7.874]],
};

/**
 * Boards whose pins are the gold strips of an edge connector and no header: the step between its places.
 * A ring covers four places, so its middle is half a step off.
 */
const EDGE_STEP: Readonly<Record<string, number>> = { 'microbit-v2': 1.27 };

/** Boards on which no light shows that they have power. */
const NO_POWER_LIGHT: ReadonlySet<string> = new Set(['pico', 'picow', 'pico2', 'pico2w', 'nodemcu-v2', 'd1-mini', 'xiao-esp32c3', 'teensy40']);

const inside = (board: BoardDef, x: number, y: number): boolean => {
  const [w, d] = board.size;
  if (x < 0 || y < 0 || x > w || y > d) return false;
  const line = board.outline;
  if (!line) return true;
  let within = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [line[i]!, line[j]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
};

/** The pins in rows: those with the same x, from the top. */
const rows = (board: BoardDef): BoardPin[][] => {
  const byX = new Map<number, BoardPin[]>();
  for (const p of board.pins) byX.set(p.x, [...(byX.get(p.x) ?? []), p]);
  return [...byX.values()].map((row) => row.sort((a, b) => a.y - b.y));
};

const has = (pin: BoardPin | undefined, word: RegExp): boolean => pin?.functions.some((f) => word.test(f)) ?? false;
const idsWith = (board: BoardDef, word: RegExp): string[] => board.pins.filter((p) => has(p, word)).map((p) => p.id).sort();

it('knows every board under its own id, the common ones first', () => {
  expect(BOARDS.map((b) => b.id)).toEqual(Object.keys(PIN_COUNT));
  for (const b of BOARDS) expect(boardOf(b.id)).toBe(b);
  expect(boardOf('none')).toBeUndefined();
  expect(notesOf('none').estimated).toEqual([]);
});

describe.each(BOARDS.map((b) => [b.id, b] as const))('%s', (id, board) => {
  it('has the right number of pins, each with its own id and its own place', () => {
    expect(board.pins.length).toBe(PIN_COUNT[id]);
    expect(new Set(board.pins.map((p) => p.id)).size).toBe(board.pins.length);
    expect(new Set(board.pins.map((p) => `${p.x},${p.y}`)).size).toBe(board.pins.length);
    for (const p of board.pins) expect(p.id).toMatch(/^[a-z0-9]+$/);
  });

  it('has every pin inside the board, clear of the holes', () => {
    for (const p of board.pins) {
      // The whole pad of a pin, not only its middle.
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) expect(inside(board, p.x + dx, p.y + dy), `${p.id} is on the board`).toBe(true);
      for (const hole of board.holes) expect(Math.hypot(p.x - hole.x, p.y - hole.y), `${p.id} is clear of a hole`).toBeGreaterThan(hole.d / 2 + 1);
    }
    for (const hole of board.holes) {
      expect(hole.d).toBeGreaterThan(0);
      expect(inside(board, hole.x, hole.y)).toBe(true);
    }
  });

  it('has its pins in straight rows, 2.54 mm apart', () => {
    const odd = ODD_STEPS[id] ?? [];
    const found: string[] = [];
    for (const row of rows(board)) {
      row.forEach((p, i) => {
        const next = row[i + 1];
        if (!next) return;
        const step = next.y - p.y;
        if (Math.abs(step / PITCH - Math.round(step / PITCH)) * PITCH < NEAR) return;
        const known = odd.find(([from, to, mm]) => from === p.id && to === next.id && Math.abs(mm - step) < NEAR);
        expect(known, `${p.id} to ${next.id}: ${step.toFixed(3)} mm`).toBeDefined();
        found.push(p.id);
      });
    }
    expect(found).toEqual(odd.map(([from]) => from));
    // Every pin has a neighbour one step away, beside or below it, so no pin is half a step out of line.
    const edge = EDGE_STEP[id];
    if (edge !== undefined) {
      const first = board.pins[0]!;
      for (const p of board.pins) {
        expect(p.y, `${p.id} is in the line of the edge`).toBe(first.y);
        const halves = (p.x - first.x) / (edge / 2);
        expect(Math.abs(halves - Math.round(halves)) * (edge / 2), `${p.id} is in a place of the edge`).toBeLessThan(NEAR);
      }
      return;
    }
    const beside = (a: BoardPin, b: BoardPin): boolean => Math.abs(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) - PITCH) < NEAR && (a.x === b.x || a.y === b.y);
    for (const p of board.pins) expect(board.pins.some((o) => beside(o, p)), `${p.id} has a neighbour`).toBe(true);
  });

  it('says for every pin what it is, and never claims more current than the chip stands', () => {
    for (const p of board.pins) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.functions.length, `${p.id} can do something`).toBeGreaterThan(0);
      if (p.volts !== null) expect(p.volts).toBeGreaterThanOrEqual(0);
      if (p.amps !== null) expect(p.amps).toBeLessThanOrEqual(0.05);
      if (p.kind === 'ground') expect(p.volts).toBe(0);
      if (p.warning !== undefined) expect(p.warning).toMatch(/\.$/);
    }
    expect(board.pins.some((p) => p.kind === 'ground')).toBe(true);
    expect(board.pins.some((p) => p.kind === 'power')).toBe(true);
  });

  it('says how many volts its pins stand, and warns of it when that is less than 5 V', () => {
    expect(board.facts.some((f) => /Voltage of (the|a) pin/.test(f.name)), 'a fact about it').toBe(true);
    const io = board.pins.filter((p) => p.kind === 'digital' || p.kind === 'analog');
    for (const p of io) expect(p.volts, `${p.id} has a limit`).not.toBeNull();
    if (io.some((p) => p.volts! < 5)) expect(board.warnings.some((w) => /5 V/.test(w))).toBe(true);
  });

  it('has a source for every fact, and every source says what it is for', () => {
    expect(board.facts.length).toBeGreaterThan(0);
    for (const fact of board.facts) {
      expect(board.sources[fact.source], `${fact.name} has a source`).toBeDefined();
      expect(fact.value.length).toBeGreaterThan(0);
    }
    expect(new Set(board.facts.map((f) => f.name)).size).toBe(board.facts.length);
    for (const s of board.sources) {
      expect(s.for.length).toBeGreaterThan(0);
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.url).toMatch(/^https:\/\/\S+$/);
    }
    // The pins and the shape have their sources too.
    expect(board.sources.some((s) => /pin/.test(s.for))).toBe(true);
    expect(board.sources.some((s) => /outline|size|holes/.test(s.for))).toBe(true);
    expect(board.page).toMatch(/^https:\/\/\S+$/);
    expect(board.about).toMatch(/\.$/);
    for (const w of board.warnings) expect(w).toMatch(/\.$/);
  });

  it('has a shape that can be built: real sizes, on the board, lights worked by a pin that exists', () => {
    const [w, d, t] = board.size;
    expect(Math.min(w, d, t)).toBeGreaterThan(0);
    const ids = new Set(board.pins.map((p) => p.id));
    for (const s of board.solids) {
      expect(s.height).toBeGreaterThan(0);
      const [sx, sy] = 'box' in s ? s.box : [s.round, s.round];
      expect(Math.min(sx, sy)).toBeGreaterThan(0);
      // A socket may stand out over the edge, but its middle is on the board.
      expect(inside(board, s.at[0], s.at[1]), `${s.name} is on the board`).toBe(true);
      expect(s.name?.length, 'a part has a name to show').toBeGreaterThan(0);
      if (s.light) expect(s.light.from === 'power' || ids.has(s.light.from), `${s.name} is worked by a pin`).toBe(true);
      // Under the board means under its underside, not inside it.
      if ((s.z ?? 0) < 0) expect((s.z ?? 0) + s.height).toBeLessThanOrEqual(-t + 0.001);
    }
    if (!NO_POWER_LIGHT.has(id)) expect(board.solids.some((s) => s.light?.from === 'power')).toBe(true);
  });

  it('says what is estimated, in whole sentences', () => {
    const { estimated, usualAmps } = notesOf(id);
    expect(estimated.length).toBeGreaterThan(0);
    for (const text of [...estimated, ...(usualAmps === undefined ? [] : [usualAmps])]) expect(text).toMatch(/^[A-Z0-9].*\.$/);
  });

  it('has a part in the circuit when a program can run on it, and a part that says so when none can', () => {
    const part = PARTS.find((p) => p.board === id);
    if (board.virtual === 'program') expect(part).toBeDefined();
    if (part) expect(/wiring only/.test(part.about)).toBe(board.virtual === 'information');
  });
});

describe('the boards and the parts of the circuit', () => {
  const boardParts = PARTS.filter((p) => p.board !== undefined && boardOf(p.board)?.virtual === 'program');

  it('are the boards that run a program', () => {
    expect(boardParts.map((p) => [p.type, p.board]).sort()).toEqual([
      ['arduino-mega', 'mega'],
      ['arduino-nano', 'nano'],
      ['arduino-uno', 'uno'],
      ['esp32-devkit-v1', 'esp32-devkit-v1'],
      ['pico', 'pico'],
    ]);
  });

  it.each(boardParts.map((p) => [p.type, p] as const))('%s has every pin of its board and the other way round, but for a named few', (_, part) => {
    const board = boardOf(part.board!)!;
    const [onPart, onBoard] = [new Set(part.pins.map((p) => p.id)), new Set(board.pins.map((p) => p.id))];
    expect([...onPart].filter((id) => !onBoard.has(id)), 'pins of the part that the board lacks').toEqual([]);
    expect([...onBoard].filter((id) => !onPart.has(id)).sort()).toEqual(Object.keys(ONLY_ON_THE_BOARD[board.id] ?? {}).sort());
  });

  it('names no pin as an exception that the part has after all', () => {
    for (const [id, reasons] of Object.entries(ONLY_ON_THE_BOARD)) {
      const part = PARTS.find((p) => p.board === id)!;
      for (const pin of Object.keys(reasons)) expect(part.pins.some((p) => p.id === pin)).toBe(false);
    }
  });
});

describe('facts that were wrong before, or that hurt a beginner', () => {
  const [uno, nano, esp32] = [boardOf('uno')!, boardOf('nano')!, boardOf('esp32-devkit-v1')!];
  const pin = (board: BoardDef, id: string): BoardPin | undefined => board.pins.find((p) => p.id === id);

  it('Uno and Nano: PWM on 3, 5, 6, 9, 10 and 11, I2C on A4 and A5, SPI on 10 to 13, the light on 13', () => {
    for (const board of [uno, nano]) {
      expect(idsWith(board, /^PWM$/)).toEqual(['d10', 'd11', 'd3', 'd5', 'd6', 'd9']);
      expect(idsWith(board, /^SPI /)).toEqual(['d10', 'd11', 'd12', 'd13']);
      expect(idsWith(board, /^I2C SDA$/).filter((id) => id !== 'sda')).toEqual(['a4']);
      expect(idsWith(board, /^I2C SCL$/).filter((id) => id !== 'scl')).toEqual(['a5']);
      expect(board.solids.find((s) => s.light?.from === 'd13')?.light?.colour).toBe('yellow');
      // 20 mA is what Arduino allows. 40 mA is where the chip breaks, and was once given as normal (D59).
      for (const p of board.pins.filter((x) => /^d\d+$/.test(x.id))) expect(p.amps).toBe(0.02);
      expect(pin(board, '3v3')?.amps).toBe(0.05);
      expect(notesOf(board.id).usualAmps).toBeUndefined();
    }
  });

  it('Uno: the wider step between pins 7 and 8, and SDA and SCL as the same chip pins as A4 and A5', () => {
    expect(pin(uno, 'd7')!.y - pin(uno, 'd8')!.y).toBeCloseTo(4.064, 3);
    expect(pin(uno, 'sda')?.chip).toBe(pin(uno, 'a4')?.chip);
    expect(pin(uno, 'scl')?.chip).toBe(pin(uno, 'a5')?.chip);
    expect(uno.size.slice(0, 2)).toEqual([53.34, 68.58]);
  });

  it('Nano: A6 and A7 are inputs of the converter only, and the chip sits turned', () => {
    for (const id of ['a6', 'a7']) {
      expect(pin(nano, id)?.amps).toBe(0);
      expect(pin(nano, id)?.warning).toMatch(/Analog input only/);
    }
    // The two rows fit a breadboard: 15.24 mm apart.
    expect(pin(nano, 'd12')!.x - pin(nano, 'd13')!.x).toBeCloseTo(15.24, 3);
    expect(nano.solids.find((s) => s.text === 'ATMEGA328P')?.angle).toBe(45);
  });

  it('ESP32: 3.3 V pins, four inputs only, start-up pins with a warning, and no pin of the flash memory', () => {
    const gpio = esp32.pins.filter((p) => p.id.startsWith('gpio'));
    expect(gpio.length).toBe(25);
    for (const p of gpio) expect(p.volts).toBe(3.6);
    for (const id of ['gpio34', 'gpio35', 'gpio36', 'gpio39']) {
      expect(pin(esp32, id)?.amps).toBe(0);
      expect(pin(esp32, id)?.warning).toMatch(/^Input only/);
      expect(has(pin(esp32, id), /^PWM$/)).toBe(false);
    }
    for (const id of ['gpio2', 'gpio5', 'gpio12', 'gpio15']) expect(pin(esp32, id)?.warning, id).toMatch(/starts|uploaded/);
    for (const n of [0, 6, 7, 8, 9, 10, 11]) expect(pin(esp32, `gpio${n}`)).toBeUndefined();
    expect([pin(esp32, 'gpio21'), pin(esp32, 'gpio22')].map((p) => p?.functions[0])).toEqual(['I2C SDA', 'I2C SCL']);
    expect(esp32.solids.find((s) => s.light?.from === 'gpio2')?.light?.colour).toBe('blue');
    // Two rows of 15, 25.4 mm apart, with EN, VP and VN in this order.
    expect(pin(esp32, 'gpio23')!.x - pin(esp32, 'en')!.x).toBeCloseTo(25.4, 3);
    expect(rows(esp32).map((r) => r.length)).toEqual([15, 15]);
    expect(rows(esp32)[0]!.slice(0, 3).map((p) => p.name)).toEqual(['EN', 'VP', 'VN']);
    // Its currents are what a pin usually drives, and VIN has no confirmed limit: both are said, not shown as limits.
    expect(notesOf(esp32.id).usualAmps).toMatch(/not a hard limit/);
    expect(pin(esp32, 'vin')?.volts).toBeNull();
  });

  it('NodeMCU and D1 mini: the printed numbers are not those of the chip, A0 takes 3.2 V, and the start-up pins have a warning', () => {
    const NUMBERS = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, RX: 3, TX: 1 };
    for (const board of [boardOf('nodemcu-v2')!, boardOf('d1-mini')!]) {
      for (const [name, n] of Object.entries(NUMBERS)) expect(board.pins.find((p) => p.name === name)?.id, name).toBe(`gpio${n}`);
      expect(pin(board, 'a0')?.volts).toBe(3.2);
      for (const id of ['gpio0', 'gpio2', 'gpio15']) expect(pin(board, id)?.warning, id).toMatch(/when the board starts/);
      expect(has(pin(board, 'gpio16'), /PWM|interrupt/)).toBe(false);
      expect([pin(board, 'gpio4'), pin(board, 'gpio5')].map((p) => p?.functions[0])).toEqual(['I2C SDA', 'I2C SCL']);
      for (const p of board.pins.filter((x) => x.id.startsWith('gpio'))) expect([p.volts, p.amps]).toEqual([3.6, 0.012]);
    }
    // The pins of the flash memory are on the NodeMCU's header, and must not look free.
    for (const n of [6, 7, 8, 9, 10, 11]) expect(pin(boardOf('nodemcu-v2')!, `gpio${n}`)?.warning, `gpio${n}`).toMatch(/flash memory/);
  });

  it('ESP32-S3 and ESP32-C3: start-up pins, pins of the memory, and the usual I2C pins of each board', () => {
    const [s3, c3, xiao] = [boardOf('esp32-s3-devkitc-1')!, boardOf('esp32-c3-devkitm-1')!, boardOf('xiao-esp32c3')!];
    for (const n of [0, 3, 45, 46]) expect(pin(s3, `gpio${n}`)?.warning, `S3 gpio${n}`).toMatch(/when the board starts/);
    for (const n of [35, 36, 37]) expect(pin(s3, `gpio${n}`)?.warning, `S3 gpio${n}`).toMatch(/octal memory/);
    expect(idsWith(s3, /^analog input ADC1/).length).toBe(10);
    expect(idsWith(s3, /^analog input ADC2/).length).toBe(10);
    expect(idsWith(s3, /colour light/)).toEqual(['gpio38', 'gpio48']);
    for (const board of [c3, xiao]) for (const n of [2, 8, 9]) expect(pin(board, `gpio${n}`)?.warning, `${board.id} gpio${n}`).toMatch(/when the board starts/);
    expect([...idsWith(c3, /^I2C SDA/), ...idsWith(c3, /^I2C SCL/)]).toEqual(['gpio8', 'gpio9']);
    expect([...idsWith(xiao, /^I2C SDA/), ...idsWith(xiao, /^I2C SCL/)]).toEqual(['gpio6', 'gpio7']);
  });

  it('XIAO: the same places for the same names on both boards, 15.24 mm between the rows', () => {
    const [c3, rp] = [boardOf('xiao-esp32c3')!, boardOf('xiao-rp2040')!];
    expect(c3.pins.map((p) => p.name)).toEqual(['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', '5V', 'GND', '3V3', 'D10', 'D9', 'D8', 'D7']);
    expect(rp.pins.map((p) => p.name)).toEqual(c3.pins.map((p) => p.name));
    for (const board of [c3, rp]) expect(pin(board, '5v')!.x - board.pins[0]!.x).toBeCloseTo(15.24, 3);
    expect([...idsWith(rp, /SPI SCK$/), ...idsWith(rp, /SPI MISO$/), ...idsWith(rp, /SPI MOSI$/)]).toEqual(['gp2', 'gp4', 'gp3']);
  });

  it('STM32 boards: pins that break at 5 V, weak pins, lights, and the pins that the Nucleo has twice', () => {
    const [blue, black, nucleo] = [boardOf('bluepill')!, boardOf('blackpill')!, boardOf('nucleo-f401re')!];
    const only3v3 = (board: BoardDef): string[] => board.pins.filter((p) => /^p[a-h]\d+$/.test(p.id) && p.volts === 3.6).map((p) => p.id).sort();
    expect(only3v3(blue)).toEqual(['pa0', 'pa1', 'pa2', 'pa3', 'pa4', 'pa5', 'pa6', 'pa7', 'pb0', 'pb1', 'pb5', 'pc13', 'pc14', 'pc15']);
    expect(only3v3(black)).toEqual(['pa0', 'pb5']);
    expect(only3v3(nucleo)).toEqual([]);
    // An analog input never stands 5 V, and that is said wherever the pin itself does as a digital one.
    for (const board of [black, nucleo]) for (const p of board.pins.filter((x) => x.kind === 'analog')) expect(p.warning, p.id).toMatch(/3\.[36] V/);
    for (const board of [blue, black, nucleo]) {
      for (const id of ['pc13', 'pc14', 'pc15']) expect(pin(board, id)?.amps).toBe(0.003);
      expect(notesOf(board.id).usualAmps).toMatch(/25 mA/);
    }
    // Both small boards from the USB socket on: B12 at the left, and the same usual pins.
    for (const board of [blue, black]) {
      expect(rows(board).map((r) => r.length).filter((n) => n > 1)).toEqual([20, 20]);
      expect(rows(board)[0]![0]!.id).toBe('pb12');
      expect(rows(board)[0]!.at(-1)!.kind).toBe('power');
      expect([pin(board, 'pb7'), pin(board, 'pb6'), pin(board, 'pa9')].map((p) => p?.functions[0])).toEqual(['the usual I2C SDA', 'the usual I2C SCL', expect.stringMatching(/TX/)]);
      expect(board.solids.find((s) => s.light?.from === 'pc13')).toBeDefined();
    }
    expect(pin(blue, 'pb11')).toBeDefined();
    expect(pin(black, 'pb11')).toBeUndefined();
    // Every Arduino pin of the Nucleo is on the morpho header too, with the same chip pin, and both say so.
    const arduino = nucleo.pins.filter((p) => /^[da]\d+$/.test(p.id));
    expect(arduino.length).toBe(22);
    for (const p of arduino) {
      const twin = pin(nucleo, p.chip!.toLowerCase());
      expect(twin?.chip, p.id).toBe(p.chip);
      expect(p.functions).toContain(`the same pin as ${p.chip} on the morpho header`);
      expect(twin?.functions).toContain(`the same pin as ${p.name} on the Arduino header`);
    }
    for (const id of ['d0', 'd1', 'pa2', 'pa3']) expect(pin(nucleo, id)?.warning).toMatch(/not joined to the chip/);
    expect([pin(nucleo, 'd13')?.chip, pin(nucleo, 'd14')?.chip, pin(nucleo, 'a5')?.chip]).toEqual(['PA5', 'PB9', 'PC0']);
  });

  it('Leonardo, Micro, Uno R4, Pro Mini, Teensy 4.0 and micro:bit: their own I2C and PWM pins, volts, amps and places', () => {
    const [leonardo, micro, r4, mini, teensy, microbit] = [boardOf('leonardo')!, boardOf('micro')!, boardOf('uno-r4-minima')!, boardOf('pro-mini')!, boardOf('teensy40')!, boardOf('microbit-v2')!];
    // The ATmega32U4 has I2C on 2 and 3, not on A4 and A5 as the Uno, and PWM on 13 too.
    for (const board of [leonardo, micro]) {
      expect(idsWith(board, /^PWM$/).filter((id) => id !== 'scl')).toEqual(['d10', 'd11', 'd13', 'd3', 'd5', 'd6', 'd9']);
      expect([pin(board, 'd2')?.chip, pin(board, 'd3')?.chip]).toEqual(['PD1', 'PD0']);
      expect([has(pin(board, 'd2'), /^I2C SDA/), has(pin(board, 'd3'), /^I2C SCL/)]).toEqual([true, true]);
      expect(has(pin(board, 'a4'), /I2C/)).toBe(false);
    }
    expect(rows(micro).map((r) => r.length)).toEqual([17, 17]);
    // The R4 looks like an Uno, but one pin gives 8 mA, not 20.
    for (const p of r4.pins.filter((x) => /^d\d+$/.test(x.id))) expect(p.amps, p.id).toBe(0.008);
    expect(has(pin(r4, 'a0'), /DAC/)).toBe(true);
    // A6 and A7 of the Pro Mini are inputs of the converter only.
    for (const id of ['a6', 'a7']) expect(pin(mini, id)?.amps).toBe(0);
    expect(mini.solids.some((s) => /USB/.test(s.name ?? ''))).toBe(false);
    // Neither of these two stands 5 V.
    for (const board of [teensy, microbit]) for (const p of board.pins.filter((x) => /^[dp]\d+$/.test(x.id))) expect(p.volts, p.id).toBe(3.6);
    for (const id of ['d16', 'd17', 'd20', 'd21']) expect(has(pin(teensy, id), /^PWM$/), id).toBe(false);
    // The rings of the micro:bit stand where the maker's drawing has them, and the display shares its pins.
    expect(['p0', 'p1', 'p2', '3v3', 'gnd2'].map((id) => pin(microbit, id)!.x.toFixed(2))).toEqual(['4.21', '14.37', '25.80', '37.23', '47.39']);
    expect(idsWith(microbit, /of the display$/)).toEqual(['p10', 'p3', 'p4', 'p6', 'p7']);
    expect([pin(microbit, 'p19')?.functions[0], pin(microbit, 'p20')?.functions[0]]).toEqual(['I2C SCL', 'I2C SDA']);
  });

  it('Mega: the chip pin of every pin, PWM on 2 to 13 and 44 to 46, I2C on 20 and 21, SPI on 50 to 53', () => {
    const mega = boardOf('mega')!;
    const digital = [...Array(54).keys()].map((n) => pin(mega, `d${n}`)!);
    // The order in the Arduino core's own table.
    const ports = 'E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0';
    expect(digital.map((p) => p.chip!.slice(1)).join(' ')).toBe(ports);
    expect(digital.flatMap((p, n) => (has(p, /^PWM$/) ? [n] : []))).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46]);
    expect(digital.flatMap((p, n) => (has(p, /^interrupt/) ? [n] : []))).toEqual([2, 3, 18, 19, 20, 21]);
    expect([digital[20], digital[21], digital[50], digital[51], digital[52], digital[53]].map((p) => p?.functions[0])).toEqual(['I2C SDA', 'I2C SCL', 'SPI MISO (CIPO)', 'SPI MOSI (COPI)', 'SPI SCK', 'SPI SS']);
    for (const id of ['a4', 'a5', 'd10', 'd11']) expect(has(pin(mega, id), /I2C|SPI/), id).toBe(false);
    for (const p of digital) expect(p.amps, p.id).toBe(0.02);
    // The two rows at the end: even numbers in one, odd in the other, beside each other.
    for (let n = 22; n < 54; n += 2) expect([pin(mega, `d${n + 1}`)!.x - pin(mega, `d${n}`)!.x, pin(mega, `d${n + 1}`)!.y - pin(mega, `d${n}`)!.y].map((mm) => mm.toFixed(2))).toEqual(['0.00', '2.54']);
  });

  it('Pico family: the same pins on all four, the functions of the datasheet, and 5 V only for the RP2350', () => {
    const [pico, w, two, twoW] = [boardOf('pico')!, boardOf('picow')!, boardOf('pico2')!, boardOf('pico2w')!];
    for (const board of [w, two, twoW]) expect(board.pins.map((p) => p.id)).toEqual(pico.pins.map((p) => p.id));
    // Rows of the table in the RP2040 datasheet, one from each block where something changes.
    const table: Readonly<Record<string, string>> = {
      gp0: 'I2C0 SDA, SPI0 RX, UART0 TX, PWM0 A',
      gp5: 'I2C0 SCL, SPI0 CSn, UART1 RX, PWM2 B',
      gp11: 'I2C1 SCL, SPI1 TX, UART1 RTS, PWM5 B',
      gp12: 'I2C0 SDA, SPI1 RX, UART0 TX, PWM6 A',
      gp18: 'I2C1 SDA, SPI0 SCK, UART0 CTS, PWM1 A',
      gp21: 'I2C0 SCL, SPI0 CSn, UART1 RX, PWM2 B',
      gp26: 'I2C1 SDA, SPI1 SCK, UART1 CTS, PWM5 A',
      gp28: 'I2C0 SDA, SPI1 RX, UART0 TX, PWM6 A',
    };
    for (const [id, row] of Object.entries(table)) {
      const said = pin(pico, id)!.functions.flatMap((f) => /^(?:(?:I2C|SPI|UART)\d \w+|PWM\d [AB])/.exec(f)?.[0] ?? []);
      expect(said.join(', '), id).toBe(row);
    }
    for (const board of [pico, w]) for (const p of board.pins.filter((x) => x.id.startsWith('gp'))) expect(p.volts, p.id).toBe(3.6);
    for (const board of [two, twoW]) {
      expect(pin(board, 'gp0')?.volts).toBe(5.5);
      expect(pin(board, 'gp26')?.volts).toBe(3.6);
    }
    // Beside the USB socket: GP0 at the left, VBUS at the right, 17.78 mm apart.
    expect([pin(pico, 'gp0')?.y, pin(pico, 'vbus')?.y]).toEqual([1.37, 1.37]);
    expect(pin(pico, 'vbus')!.x - pin(pico, 'gp0')!.x).toBeCloseTo(17.78, 3);
  });
});
