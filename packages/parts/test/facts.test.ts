// What a part looks like and what is told about it: its legs, its pins, its facts and its table.
import { describe, expect, it } from 'vitest';
import type { PartDef } from '@anu/contract';
import { defOf, PARTS } from '../src/index.ts';

/** A sign on paper, and no thing that stands on a table. */
const NO_BODY = ['ground'];
const CELLS = ['L', 'H', 'X', '↑', '↓', 'Z', 'Q0', '/Q0'];

describe.each(PARTS.map((def) => [def.type, def] as const))('%s', (type, def) => {
  it('says what each pin is for', () => {
    for (const pin of def.pins) {
      expect(pin.role, pin.id).toBeDefined();
      // What a pin of a board can do is in the data of the board.
      if (def.category !== 'board') expect(pin.about, pin.id).toMatch(/\.$/);
    }
  });

  it('has a body with a leg for every pin, no two in one hole', () => {
    if (NO_BODY.includes(type)) return expect(def.body).toBeUndefined();
    const body = def.body;
    if (!body) throw new Error('no body');
    expect(body.size.every((mm) => mm > 0 && mm < 200)).toBe(true);
    const ids = new Set(def.pins.map((p) => p.id));
    for (const leg of body.legs) expect(ids.has(leg.pin), leg.pin).toBe(true);
    expect(new Set(body.legs.map((l) => `${l.col},${l.row}`)).size).toBe(body.legs.length);
    // The holes of a board that lies beside the breadboard are in its own data.
    if (body.shape === 'board' && !body.legs.length) return;
    expect([...new Set(body.legs.map((l) => l.pin))].sort()).toEqual([...ids].sort());
    // The two rows of a part over the gap: 7.62 mm apart for most, 15.24 mm for wide ones.
    if (body.mounts === 'gap') expect(Math.max(...body.legs.map((l) => l.row))).toBeGreaterThanOrEqual(3);
  });

  it('has facts with a source that can be opened or that says it is only a model, and a page of its maker', () => {
    expect(new Set(def.facts?.map((f) => `${f.group}: ${f.name}`)).size).toBe(def.facts?.length ?? 0);
    for (const fact of def.facts ?? []) {
      const source = def.sources[fact.source];
      if (!source) throw new Error(`${fact.name} has no source`);
      expect(source.url !== undefined || /engine/.test(source.title), fact.name).toBe(true);
    }
    if (def.page !== undefined) expect(def.page).toMatch(/^https:\/\/\S+$/);
    if (def.facts?.length) expect(def.page).toBeDefined();
  });

  it('has a table that fits its inputs and outputs', () => {
    if (!def.logic) return;
    const { inputs, outputs, rows, source } = def.logic;
    expect(def.sources[source]?.url).toMatch(/^https:/);
    for (const row of rows) {
      expect(row.length).toBe(inputs.length + outputs.length);
      for (const cell of row) expect(CELLS, row.join(' ')).toContain(cell);
    }
  });
});

describe('the chips', () => {
  const chips = PARTS.filter((def) => def.body?.shape === 'dip');
  const legOf = (def: PartDef, id: string): readonly [number, number] | undefined => {
    const leg = def.body?.legs.find((l) => l.pin === id);
    return leg && [leg.col, leg.row];
  };

  it.each(chips.map((def) => [def.type, def] as const))('%s has pin 1 at the near left and the last pin across from it', (_, def) => {
    expect(legOf(def, def.pins[0]!.id)).toEqual([0, 0]);
    expect(legOf(def, def.pins.at(-1)!.id)).toEqual([0, 3]);
  });

  it('have their ground and supply where the data sheets have them', () => {
    // Pin numbers from the data sheets: most have them at the corners, and three old ones do not.
    const at = (type: string, role: string): number[] => defOf(type)!.pins.flatMap((p, i) => (p.role === role ? [i + 1] : []));
    for (const [type, ground, power] of [['74hc00', 7, 14], ['74hc595', 8, 16], ['74hc245', 10, 20], ['74ls76', 13, 5], ['lm358', 4, 8], ['555', 1, 8]] as const) {
      expect([at(type, 'ground'), at(type, 'power')], type).toEqual([[ground], [power]]);
    }
  });
});

it('a Schmitt trigger has its own levels at the input, and not those of its family', () => {
  const level = (type: string, name: string): string | undefined => defOf(type)!.facts!.find((f) => f.name === name)?.value;
  // The surest values of SCLS085L at 4.5 V and of SDLS049: VT− at least, VT+ at most.
  expect([level('74hc14', 'An input is low up to'), level('74hc14', 'An input is high from')]).toEqual(['0.9 V (with a 4.5 V supply)', '3.13 V (with a 4.5 V supply)']);
  expect([level('74ls14', 'An input is low up to'), level('74ls14', 'An input is high from')]).toEqual(['0.5 V', '1.9 V']);
  expect([level('74hc04', 'An input is low up to'), level('74ls04', 'An input is low up to')]).toEqual(['1.35 V (with a 4.5 V supply)', '0.8 V']);
});
