import { accepts, type Shape } from '@anu/contract';
import { describe, expect, it } from 'vitest';
import { defOf, PARTS } from '../src/index.ts';
import { boardsWiring } from '../src/boards-wiring.ts';

it('has no two parts of the same type', () => {
  expect(new Set(PARTS.map((p) => p.type)).size).toBe(PARTS.length);
});

describe.each(PARTS.map((def) => [def.type, def] as const))('%s', (type, def) => {
  it('can be found by its type', () => expect(defOf(type)).toBe(def));

  it('has pins on whole grid squares, none on top of another', () => {
    expect(def.pins.length).toBeGreaterThan(0);
    for (const p of def.pins) expect([Number.isInteger(p.x), Number.isInteger(p.y)]).toEqual([true, true]);
    expect(new Set(def.pins.map((p) => `${p.x},${p.y}`)).size).toBe(def.pins.length);
    expect(new Set(def.pins.map((p) => p.id)).size).toBe(def.pins.length);
  });

  it('draws a line to every pin, also when it is on', () => {
    for (const symbol of [def.symbol, ...(def.symbolOn ? [def.symbolOn] : [])]) {
      const drawn = symbol.flatMap((s) => ('line' in s ? s.line.flatMap((x, i) => (i % 2 ? [] : [`${x},${s.line[i + 1]}`])) : []));
      for (const p of def.pins) expect(drawn).toContain(`${p.x},${p.y}`);
    }
  });

  it('has usable default values and says where its facts come from', () => {
    for (const prop of def.props) expect(accepts(prop, prop.default)).toBe(true);
    for (const key of [def.shows, def.controls]) if (key) expect(def.props.map((p) => p.key)).toContain(key);
    expect(def.sources.length).toBeGreaterThan(0);
    expect(def.about).toMatch(/\.$/);
    for (const s of def.sources) if (s.url !== undefined) expect(s.url).toMatch(/^https:\/\/\S+$/);
  });

  it('has a symbol that can be drawn, not far outside its pins', () => {
    const shapes = [...def.symbol, ...(def.symbolOn ?? [])];
    const numbers = shapes.flatMap((s) => ('line' in s ? s.line : 'circle' in s ? s.circle : 'arc' in s ? s.arc : s.at));
    expect(numbers.every(Number.isFinite)).toBe(true);
    const reach = 2 + Math.max(...def.pins.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
    for (const s of shapes) if ('line' in s) expect(s.line.every((v) => Math.abs(v) <= reach)).toBe(true);
  });

  it('has search words in small letters, and a click changes something it has', () => {
    expect(def.words.every((w) => w === w.toLowerCase() && w.length > 0)).toBe(true);
    if (def.control === 'toggle') expect(def.props.find((p) => p.key === def.controls)?.kind).toBe('flag');
    if (def.control === 'slide') expect(def.props.find((p) => p.key === def.controls)?.kind).toBe('number');
  });
});

describe('parts that a click works', () => {
  const lines = (shapes: readonly Shape[]): (readonly number[])[] => shapes.flatMap((s) => ('line' in s ? [s.line] : []));
  const circles = (shapes: readonly Shape[]): (readonly [number, number, number])[] => shapes.flatMap((s) => ('circle' in s ? [s.circle] : []));
  /** Whether a line touches the round contact: one of its points is on the circle, or it passes over the top of it. */
  const touches = (line: readonly number[], [x, y, r]: readonly [number, number, number]): boolean =>
    line.some((_, i) => i % 2 === 0 && i + 3 < line.length && line[i + 1] === line[i + 3] && Math.abs(y - line[i + 1]!) <= r + 1e-9 && Math.min(line[i]!, line[i + 2]!) <= x && x <= Math.max(line[i]!, line[i + 2]!)) ||
    line.some((v, i) => i % 2 === 0 && Math.abs(Math.hypot(v - x, line[i + 1]! - y) - r) < 1e-9);

  it.each(['switch', 'push-button'])('the %s is drawn closed when it is on: something lies on both contacts (D65)', (type) => {
    const def = defOf(type)!;
    const contacts = circles(def.symbol);
    expect(contacts.length).toBe(2);
    expect(def.symbolOn).toBeDefined();
    expect(circles(def.symbolOn!)).toEqual(contacts);
    const joins = (shapes: readonly Shape[]): boolean => lines(shapes).some((line) => contacts.every((c) => touches(line, c)));
    expect(joins(def.symbol)).toBe(false);
    expect(joins(def.symbolOn!)).toBe(true);
  });

  it('only a part that a click works has a second drawing', () => {
    for (const def of PARTS) if (def.symbolOn) expect(def.control === 'push' || (def.control === 'toggle' && def.controls !== undefined)).toBe(true);
  });
});

describe('boards', () => {
  // Those that run a program. The others have their own tests: boards-wiring.test.ts.
  const boards = PARTS.filter((def) => def.category === 'board' && !boardsWiring.includes(def));
  const MAKERS: Record<string, string[]> = {
    arduino: ['https://docs.arduino.cc/resources/pinouts/', 'https://ww1.microchip.com/'],
    pico: ['https://datasheets.raspberrypi.com/pico/', 'https://datasheets.raspberrypi.com/rp2040/'],
    'esp32-devkit-v1': ['https://www.espressif.com/sites/default/files/documentation/'],
  };

  it('are these, each named as in the list of boards', () => {
    expect(boards.map((def) => [def.type, def.board])).toEqual([
      ['arduino-uno', 'uno'],
      ['arduino-nano', 'nano'],
      ['arduino-mega', 'mega'],
      ['pico', 'pico'],
      ['esp32-devkit-v1', 'esp32-devkit-v1'],
    ]);
  });

  it.each(boards.map((def) => [def.type, def] as const))('%s has its pins in two rows as on the real board, each with its name printed beside it', (_, def) => {
    const xs = new Set(def.pins.map((p) => p.x));
    expect(xs.size).toBe(2);
    const texts = def.symbol.flatMap((s) => ('text' in s ? [s] : []));
    for (const pin of def.pins) {
      const label = texts.find((t) => t.at[1] === pin.y && Math.sign(t.at[0]) === Math.sign(pin.x));
      expect(label, pin.id).toBeDefined();
      // 5V, 3V3, GND and the like are printed as they are called; a pin that can do PWM has a ~ as on the Uno.
      // The ESP32 board has other names on it than its chip.
      if (pin.id.startsWith('gpio')) expect(pin.name.toLowerCase()).toMatch(new RegExp(`^${label!.text} \\(${pin.id}\\b`, 'i'));
      else expect(label!.text.replace('~', '').toLowerCase().replace('rst', 'reset').replace('_', '')).toBe(pin.id.replace(/^(gnd|5v)\d$/, '$1'));
      expect(label!.text.startsWith('~')).toBe(/PWM/.test(pin.name));
    }
    if (/uno|nano/.test(def.type)) expect(def.pins.filter((p) => /PWM/.test(p.name)).map((p) => p.id)).toEqual(['d3', 'd5', 'd6', 'd9', 'd10', 'd11']);
    if (def.type === 'arduino-mega') expect(def.pins.filter((p) => /PWM/.test(p.name)).map((p) => p.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46].map((n) => `d${n}`));
  });

  it('are on USB unless told otherwise, and every fact has an official page or says that it is only a model', () => {
    for (const def of boards) {
      expect(def.props).toEqual([{ kind: 'flag', key: 'usb', label: 'Powered by USB', default: true }]);
      for (const source of def.sources) expect(source.url !== undefined || /engine/.test(source.title)).toBe(true);
      for (const maker of MAKERS[def.board!.replace(/^(uno|nano|mega)$/, 'arduino')]!) expect(def.sources.some((s) => s.url?.startsWith(maker)), maker).toBe(true);
    }
  });
});
