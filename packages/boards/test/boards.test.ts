// The boards as data: pins that cannot be in a wrong place, facts that all have a source, and the same pins as the parts of the circuit.
import type { BoardDef, BoardPin } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { describe, expect, it } from 'vitest';
import { boardOf, BOARDS, notesOf } from '../src/index.ts';

/** The step between the pins of a header. */
const PITCH = 2.54;
const NEAR = 0.005;

/** How many pins each board has, counted on the maker's own pinout. */
const PIN_COUNT: Readonly<Record<string, number>> = { uno: 32, nano: 30, 'esp32-devkit-v1': 30 };

/** Pins that are on the board but not on the part of the circuit, and why. */
const ONLY_ON_THE_BOARD: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  uno: {
    sda: 'the same chip pin as A4, which the part has',
    scl: 'the same chip pin as A5, which the part has',
    nc: 'joined to nothing',
  },
  nano: { reset2: 'the same pin as reset, which the part has' },
};

/** Steps in a row of pins that are no whole number of 2.54 mm, as on the real board. */
const ODD_STEPS: Readonly<Record<string, readonly (readonly [from: string, to: string, mm: number])[]>> = {
  // The well-known gap of the Uno: 0.16 inch between pins 7 and 8.
  uno: [['d8', 'd7', 4.064]],
};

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

it('knows the three common boards, each under its own id', () => {
  expect(BOARDS.map((b) => b.id)).toEqual(['uno', 'nano', 'esp32-devkit-v1']);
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
      expect(row.length, 'no pin stands alone').toBeGreaterThan(1);
      row.forEach((p, i) => {
        const next = row[i + 1];
        if (!next) return;
        const step = next.y - p.y;
        if (Math.abs(step / PITCH - Math.round(step / PITCH)) * PITCH < NEAR) return;
        const known = odd.find(([from, to, mm]) => from === p.id && to === next.id && Math.abs(mm - step) < NEAR);
        expect(known, `${p.id} to ${next.id}: ${step.toFixed(3)} mm`).toBeDefined();
        found.push(p.id);
      });
      // Every pin has a neighbour one step away, so no pin is half a step out of line.
      for (const p of row) expect(row.some((o) => Math.abs(Math.abs(o.y - p.y) - PITCH) < NEAR), `${p.id} has a neighbour`).toBe(true);
    }
    expect(found).toEqual(odd.map(([from]) => from));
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
    expect(board.solids.some((s) => s.light?.from === 'power')).toBe(true);
  });

  it('says what is estimated, in whole sentences', () => {
    const { estimated, usualAmps } = notesOf(id);
    expect(estimated.length).toBeGreaterThan(0);
    for (const text of [...estimated, ...(usualAmps === undefined ? [] : [usualAmps])]) expect(text).toMatch(/^[A-Z0-9].*\.$/);
  });

  it('has a part in the circuit exactly when a program can run on it', () => {
    expect(PARTS.some((p) => p.board === id)).toBe(board.virtual === 'program');
  });
});

describe('the boards and the parts of the circuit', () => {
  const boardParts = PARTS.filter((p) => p.board !== undefined);

  it('are the two Arduinos', () => {
    expect(boardParts.map((p) => [p.type, p.board])).toEqual([
      ['arduino-uno', 'uno'],
      ['arduino-nano', 'nano'],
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
    expect(esp32.virtual).toBe('information');
    // Its currents are what a pin usually drives, and VIN has no confirmed limit: both are said, not shown as limits.
    expect(notesOf(esp32.id).usualAmps).toMatch(/not a hard limit/);
    expect(pin(esp32, 'vin')?.volts).toBeNull();
  });
});
