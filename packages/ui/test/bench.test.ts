// The breadboard must be the schematic: the same pins joined, nothing else joined, and never two things in one hole.
import type { BenchPlace, Circuit } from '@anu/contract';
import { filesOf, netsOf, openFiles } from '@anu/document';
import { PARTS } from '@anu/parts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildExample, EXAMPLES } from '../src/app/examples.ts';
import { holeKey, isHole } from '../src/bench/board.ts';
import { joinedPins } from '../src/bench/joined.ts';
import { layoutBench, MAX_BENCH_PARTS, type RoomOf } from '../src/bench/layout.ts';
import { isHoleEnd, problemOf, type BenchPlan, type Stand } from '../src/bench/plan.ts';
import { footprint } from '../src/models/index.ts';
import { add, defOf, newEditor, pin, wire } from './helpers.ts';

/** As the view lays parts out: by the room their models take. */
const room: RoomOf = (part, def) => footprint(def, part.props);

/** Every pin that is on the bench: of a part beside the breadboard all of them, of one in it those with a leg. */
function realPins(circuit: Circuit, plan: BenchPlan): { key: string; net: number }[] {
  const nets = netsOf(circuit, defOf, 0);
  // Every ground sign is the same point, as in the simulator.
  const signs = new Set([...circuit.parts.values()].filter((p) => p.type === 'ground').map((p) => nets.of({ part: p.id, pin: 'gnd' })));
  const netOf = (part: string, id: string): number => (signs.has(nets.of({ part, pin: id })) ? Math.min(...(signs as Set<number>)) : nets.of({ part, pin: id })!);
  return [...plan.stands.values()].flatMap((stand) => {
    const def = defOf(circuit.parts.get(stand.id)!.type)!;
    const ids = stand.on === 'beside' ? def.pins.map((p) => p.id) : [...new Set(stand.legs.map((l) => l.pin))];
    return ids.map((id) => ({ key: `${stand.id}.${id}`, net: netOf(stand.id, id) }));
  });
}

/** What must hold for every layout. `whole`: it also has to have found a place for everything. */
function sound(circuit: Circuit, plan: BenchPlan, whole: boolean): void {
  const holes = [...plan.stands.values()].flatMap((s) => (s.on === 'board' ? s.legs.map((l) => l.hole) : []));
  for (const w of plan.jumpers) for (const end of [w.a, w.b]) if (isHoleEnd(end)) holes.push(end);
  expect(holes.every(isHole)).toBe(true);
  expect(holes.every((h) => h.board < plan.boards)).toBe(true);
  expect(new Set(holes.map(holeKey)).size).toBe(holes.length);

  const joined = joinedPins(plan);
  const pins = realPins(circuit, plan);
  const netOfGroup = new Map<string, number>();
  const groupOfNet = new Map<number, string>();
  for (const { key, net } of pins) {
    const group = joined.get(key) ?? key;
    // Never a short: what the bench joins, the schematic joins.
    expect(netOfGroup.get(group) ?? net, `${key} is joined to another net`).toBe(net);
    netOfGroup.set(group, net);
    if (plan.open.includes(net)) continue;
    // And all of it: what the schematic joins, the bench joins.
    expect(groupOfNet.get(net) ?? group, `${key} is not joined to its net`).toBe(group);
    groupOfNet.set(net, group);
  }
  for (const w of plan.jumpers) for (const end of [w.a, w.b]) if (!isHoleEnd(end)) expect(plan.stands.get(end.part)?.on).toBe('beside');
  if (whole) expect([plan.homeless, plan.open, plan.refused, plan.under, plan.tooBig]).toEqual([[], [], [], [], 0]);
}

const example = (id: string): Circuit => {
  const editor = newEditor();
  editor.run('Example', buildExample(EXAMPLES.find((x) => x.id === id)!));
  return editor.circuit;
};

const REAL = PARTS.filter((def) => def.body || def.type === 'ground');
const places: fc.Arbitrary<BenchPlace> = fc.oneof(
  fc.record({ board: fc.nat({ max: 2 }), col: fc.integer({ min: 1, max: 63 }), row: fc.constantFrom(...'abcdefghij'), turn: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const) }),
  fc.record({ x: fc.integer({ min: -200, max: 200 }), y: fc.integer({ min: -100, max: 150 }), turn: fc.constantFrom(0 as const, 1 as const) }),
);
const random = fc.record({
  parts: fc.array(fc.nat({ max: REAL.length - 1 }), { minLength: 1, maxLength: 14 }),
  wires: fc.array(fc.tuple(fc.nat(), fc.nat(), fc.nat(), fc.nat()), { maxLength: 40 }),
  moved: fc.array(fc.tuple(fc.nat(), places), { maxLength: 6 }),
});

function build({ parts, wires, moved }: { parts: number[]; wires: [number, number, number, number][]; moved: [number, BenchPlace][] }): Circuit {
  const editor = newEditor();
  const ids = parts.map((n, i) => add(editor, REAL[n]!.type, i * 12, 0));
  const end = (part: number, at: number): { part: string; pin: string } => {
    const id = ids[part % ids.length]!;
    const all = defOf(editor.circuit.parts.get(id)!.type)!.pins;
    return pin(id, all[at % all.length]!.id);
  };
  // A wire that is refused (to itself, or there already) is simply not there.
  for (const [a, p, b, q] of wires) editor.run('Wire', { do: 'add-wire', from: end(a, p), to: end(b, q) });
  for (const [n, place] of moved) editor.run('Move', { do: 'place-on-bench', part: ids[n % ids.length]!, place });
  return editor.circuit;
}

describe('the breadboard', () => {
  it.each(EXAMPLES.map((x) => x.id))('is the schematic of the example %s, with every part on it', (id) => {
    const circuit = example(id);
    sound(circuit, layoutBench(circuit, defOf), true);
  });

  it.each(EXAMPLES.map((x) => x.id))('is the schematic of the example %s when the parts take the room of their models', (id) => {
    const circuit = example(id);
    sound(circuit, layoutBench(circuit, defOf, room), true);
  });

  it.each(EXAMPLES.map((x) => x.id))('is the same after the example %s is saved and opened again', (id) => {
    const circuit = example(id);
    const again = openFiles(filesOf({ id: 'p', name: 'Saved', circuit, sketch: new Map() }), defOf).project.circuit;
    expect([...circuit.parts.keys()].sort()).not.toEqual([...circuit.parts.keys()]);
    // The nets have other numbers in a circuit that was read from a file; what stands where and what is joined is the same.
    const shown = (plan: BenchPlan): unknown => [plan.boards, [...plan.stands], plan.jumpers.map(({ net: _, ...wire }) => wire), plan.homeless, plan.refused, plan.open.length];
    expect(shown(layoutBench(again, defOf))).toEqual(shown(layoutBench(circuit, defOf)));
  });

  it.each([['their data', undefined], ['their models', room]] as const)('is the schematic of any circuit, wherever the user drags the parts, with the room of %s', async (_, by) => {
    await fc.assert(
      fc.property(random, (made) => {
        const circuit = build(made);
        const plan = layoutBench(circuit, defOf, by);
        sound(circuit, plan, false);
        expect([plan.homeless, plan.open]).toEqual([[], []]);
      }),
      { numRuns: 200 },
    );
  }, 120_000);

  it('puts ground and the supply on the rails, a chip over the gap and the battery beside it', () => {
    const editor = newEditor();
    const [battery, chip, r, led, gnd] = [add(editor, 'battery', 0, 0), add(editor, '555', 10, 0), add(editor, 'resistor', 20, 0), add(editor, 'led', 30, 0), add(editor, 'ground', 0, 10)];
    wire(editor, pin(battery, 'plus'), pin(chip, 'vcc'));
    wire(editor, pin(battery, 'minus'), pin(gnd, 'gnd'));
    wire(editor, pin(chip, 'gnd'), pin(gnd, 'gnd'));
    wire(editor, pin(chip, 'out'), pin(r, '1'));
    wire(editor, pin(r, '2'), pin(led, 'a'));
    wire(editor, pin(led, 'k'), pin(gnd, 'gnd'));
    const plan = layoutBench(editor.circuit, defOf);
    sound(editor.circuit, plan, true);
    const stand = plan.stands.get(chip)!;
    expect(stand.on === 'board' && new Set(stand.legs.map((l) => l.hole.row))).toEqual(new Set(['e', 'f']));
    expect(plan.stands.get(battery)!.on).toBe('beside');
    // Black wires end in a minus rail, red ones in a plus rail, and both leads of the battery are there.
    for (const w of plan.jumpers) {
      const rails = [w.a, w.b].flatMap((e) => (isHoleEnd(e) && e.row.length === 2 ? [e.row[1]] : []));
      if (w.colour === 'black' || w.colour === 'red') expect(rails.includes(w.colour === 'black' ? '-' : '+')).toBe(true);
      else expect(rails).toEqual([]);
    }
    expect(plan.jumpers.filter((w) => [w.a, w.b].some((e) => !isHoleEnd(e) && e.part === battery)).map((w) => w.colour).sort()).toEqual(['black', 'red']);
    // The resistor stands between the chip's output and the LED, a leg in the strip of each: no wire is needed there.
    expect(plan.jumpers.filter((w) => w.colour !== 'black' && w.colour !== 'red')).toEqual([]);
  });

  it('lays a board beside the breadboard when its own body would cover the holes its wires need', () => {
    const editor = newEditor();
    const [board, ground, r] = [add(editor, 'esp32-devkit-v1', 0, 0), add(editor, 'ground', 0, 20), add(editor, 'resistor', 30, 0)];
    const all = defOf('esp32-devkit-v1')!.pins;
    for (const p of all) editor.run('Wire', { do: 'add-wire', from: pin(board, p.id), to: p === all[3] ? pin(r, '1') : pin(ground, 'gnd') });
    const plan = layoutBench(editor.circuit, defOf);
    sound(editor.circuit, plan, true);
    expect([plan.stands.get(board)!.on, plan.stands.get(r)!.on, plan.under]).toEqual(['beside', 'board', []]);
    expect(problemOf(plan, () => 'U1')).toBe('');
    // A chip that leaves holes free stays on the board.
    expect(layoutBench(example('blinker'), defOf).stands.get('timer')!.on).toBe('board');
  });

  it('keeps a place the user chose, and refuses one that would join what is not joined', () => {
    const editor = newEditor();
    const [r, led] = [add(editor, 'resistor', 0, 0), add(editor, 'led', 10, 0)];
    wire(editor, pin(r, '2'), pin(led, 'a'));
    const at = (id: string): unknown => {
      const stand = layoutBench(editor.circuit, defOf).stands.get(id)!;
      return stand.on === 'board' && [stand.at, stand.turn, stand.fixed];
    };
    editor.run('Move', { do: 'place-on-bench', part: r, place: { board: 0, col: 40, row: 'h', turn: 2 } });
    expect(at(r)).toEqual([{ board: 0, col: 40, row: 'h' }, 2, true]);
    sound(editor.circuit, layoutBench(editor.circuit, defOf), true);
    // The LED with its cathode in the strip of the resistor's other end: a short in the making.
    editor.run('Move', { do: 'place-on-bench', part: led, place: { board: 0, col: 39, row: 'j', turn: 0 } });
    const plan = layoutBench(editor.circuit, defOf);
    expect(plan.refused).toEqual([led]);
    sound(editor.circuit, plan, false);
    // Upright in one strip, both legs joined by the board.
    editor.run('Move', { do: 'place-on-bench', part: led, place: { board: 0, col: 10, row: 'b', turn: 1 } });
    expect(layoutBench(editor.circuit, defOf).refused).toEqual([led]);
    // In free holes, but inside the body of the resistor.
    editor.run('Move', { do: 'place-on-bench', part: led, place: { board: 0, col: 37, row: 'i', turn: 0 } });
    expect(layoutBench(editor.circuit, defOf).refused).toEqual([led]);
    // And a battery on top of the breadboard.
    const battery = add(editor, 'battery', 0, 20);
    editor.run('Move', { do: 'place-on-bench', part: battery, place: { x: 0, y: 0, turn: 0 } });
    expect(layoutBench(editor.circuit, defOf).refused).toEqual([battery, led]);
    editor.run('Move', { do: 'place-on-bench', part: battery, place: { x: -140, y: 0, turn: 1 } });
    expect([layoutBench(editor.circuit, defOf).refused, layoutBench(editor.circuit, defOf).stands.get(battery)]).toEqual([[led], { id: battery, on: 'beside', x: -140, z: 0, turn: 1, fixed: true }]);
    // A part that Anu lays beside the board keeps clear of one the user laid where it would have gone.
    const uno = add(editor, 'arduino-uno', 0, 40);
    const free = layoutBench(editor.circuit, defOf).stands.get(uno)!;
    if (free.on === 'beside') editor.run('Move', { do: 'place-on-bench', part: battery, place: { x: Math.round(free.x), y: Math.round(free.z), turn: 0 } });
    const [a, b] = [battery, uno].map((id) => layoutBench(editor.circuit, defOf).stands.get(id)!) as [Stand, Stand];
    expect(a.on === 'beside' && b.on === 'beside' && a.fixed && (Math.abs(a.x - b.x) >= (48.5 + 68.6) / 2 || Math.abs(a.z - b.z) >= (26.5 + 53.4) / 2)).toBe(true);
  });

  it('does not move the other parts when one is added', () => {
    const circuit = example('led');
    const before = layoutBench(circuit, defOf);
    const editor = newEditor();
    editor.run('Example', buildExample(EXAMPLES.find((x) => x.id === 'led')!));
    add(editor, '555', 40, 0);
    add(editor, 'capacitor', 50, 0);
    const after = layoutBench(editor.circuit, defOf);
    for (const [id, stand] of before.stands) expect(after.stands.get(id)).toEqual(stand);
    expect(after.stands.size).toBe(before.stands.size + 2);
  });

  it('takes a second breadboard when the first is full, and is still the schematic', () => {
    const editor = newEditor();
    const ground = add(editor, 'ground', 0, 0);
    const battery = add(editor, 'battery', 0, 4);
    wire(editor, pin(battery, 'minus'), pin(ground, 'gnd'));
    let last = pin(battery, 'plus');
    for (let i = 0; i < 64; i++) {
      const type = ['resistor', 'led', '555', 'capacitor', '2n3904'][i % 5]!;
      const id = add(editor, type, i * 6, 10);
      const pins = defOf(type)!.pins;
      wire(editor, last, pin(id, pins[0]!.id));
      if (i % 3 === 0) wire(editor, pin(id, pins.at(-1)!.id), pin(ground, 'gnd'));
      last = pin(id, pins[1]!.id);
    }
    const plan = layoutBench(editor.circuit, defOf);
    expect(plan.boards).toBeGreaterThan(1);
    sound(editor.circuit, plan, true);
  });

  // The part is there before its wires are, so nothing tells yet which legs get one.
  it.each(PARTS.filter((def) => def.body?.legs.length).map((def) => def.type))('ends no wire under %s when every pin of it is wired, and lays it beside the board if it must', (type) => {
    const editor = newEditor();
    const board = add(editor, type, 0, 0);
    defOf(type)!.pins.forEach((p, i) => wire(editor, pin(board, p.id), pin(add(editor, 'resistor', 10 + (i % 20) * 8, 10 + Math.floor(i / 20) * 8), '1')));
    const plan = layoutBench(editor.circuit, defOf, room);
    sound(editor.circuit, plan, false);
    expect(plan.under).toEqual([]);
  });

  it('says which part has a wire under it', () => {
    const plan: BenchPlan = { boards: 1, stands: new Map(), jumpers: [], refused: [], homeless: [], open: [], under: ['u1'], tooBig: 0 };
    expect(problemOf(plan, () => 'HC-SR04 1')).toBe('Plug in the wires under HC-SR04 1 first, then the part.');
  });

  it('lays nothing out, at once, when a circuit has more parts than it can place in good time', () => {
    const editor = newEditor();
    const id = add(editor, 'resistor', 0, 0);
    const first = editor.circuit.parts.get(id)!;
    const many = (n: number): Circuit => ({ ...editor.circuit, parts: new Map(Array.from({ length: n }, (_, i) => [`r${i}`, { ...first, id: `r${i}` }])) });
    const big = many(20_000);
    const start = process.cpuUsage();
    const plan = layoutBench(big, defOf, room);
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(100);
    expect([plan.tooBig, plan.stands.size, plan.jumpers]).toEqual([20_000, 0, []]);
    expect(problemOf(plan, (id) => id)).toBe('This circuit is too big for breadboards (20000 parts). The schematic shows all of it.');
    expect(layoutBench(many(MAX_BENCH_PARTS + 1), defOf).tooBig).toBe(MAX_BENCH_PARTS + 1);
    const most = layoutBench(many(MAX_BENCH_PARTS), defOf);
    expect([most.tooBig, most.stands.size + most.homeless.length]).toEqual([0, MAX_BENCH_PARTS]);
  });

  it('is laid out in well under a frame for fifty parts', () => {
    const editor = newEditor();
    const ground = add(editor, 'ground', 0, 0);
    let last: { part: string; pin: string } | null = null;
    for (let i = 0; i < 50; i++) {
      const type = ['resistor', 'led', 'capacitor', '2n3904', 'resistor', '555'][i % 6]!;
      const id = add(editor, type, i * 6, 10);
      const pins = defOf(type)!.pins;
      if (last) wire(editor, last, pin(id, pins[0]!.id));
      if (i % 4 === 0) wire(editor, pin(id, pins.at(-1)!.id), pin(ground, 'gnd'));
      last = pin(id, pins[1]!.id);
    }
    const circuit = editor.circuit;
    for (let i = 0; i < 5; i++) layoutBench(circuit, defOf);
    // Processor time, not the clock: other programs may be busy.
    const times = Array.from({ length: 9 }, () => {
      const start = process.cpuUsage();
      layoutBench(circuit, defOf);
      return process.cpuUsage(start).user / 1000;
    }).sort((a, b) => a - b);
    expect(times[4]).toBeLessThan(30);
  });
});
