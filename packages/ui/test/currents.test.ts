import { describe, expect, it } from 'vitest';
import { netsOf } from '@anu/document';
import { pinOffsets } from '@anu/contract';
import { planCurrents } from '../src/logic/currents.ts';
import type { Editor } from '../src/app/editor.ts';
import { add, defOf, newEditor, pin, wire } from './helpers.ts';

/** Currents in every wire, for pins given as `[part, pin, amps]`. */
function flows(editor: Editor, amps: [string, string, number][]): ReadonlyMap<string, number> {
  const offsets = pinOffsets(netsOf(editor.circuit, defOf, 1).netlist);
  const slot = (part: string, name: string): number => offsets.get(part)! + defOf(editor.circuit.parts.get(part)!.type)!.pins.findIndex((p) => p.id === name);
  const all = new Float32Array(100);
  for (const [part, name, a] of amps) all[slot(part, name)] = a;
  return planCurrents(editor.circuit, slot)(all);
}

describe('current in each wire', () => {
  it('follows the wire from its end a to its end b', () => {
    const e = newEditor();
    const [r1, r2] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0)];
    const there = wire(e, pin(r1, '2'), pin(r2, '1'));
    // R1 gives 5 mA to the net, R2 takes it.
    expect(flows(e, [[r1, '2', -0.005], [r2, '1', 0.005]]).get(there)).toBeCloseTo(0.005, 9);
    expect(flows(e, [[r1, '2', 0.005], [r2, '1', -0.005]]).get(there)).toBeCloseTo(-0.005, 9);
  });

  it('splits at a junction', () => {
    const e = newEditor();
    const [r1, r2, r3] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0), add(e, 'resistor', 5, 6, { turn: 1 })];
    const first = wire(e, pin(r1, '2'), pin(r2, '1'));
    wire(e, pin(r3, '1'), { wire: first, at: { x: 5, y: 0 } });
    const f = flows(e, [[r1, '2', -0.003], [r2, '1', 0.001], [r3, '1', 0.002]]);
    const into = (part: string, name: string): number => {
      const w = [...e.circuit.wires.values()].find((x) => [x.a, x.b].some((end) => 'part' in end && end.part === part && end.pin === name))!;
      const atB = 'part' in w.b && w.b.part === part;
      return f.get(w.id)! * (atB ? 1 : -1);
    };
    expect(into(r2, '1')).toBeCloseTo(0.001, 9);
    expect(into(r3, '1')).toBeCloseTo(0.002, 9);
    expect(into(r1, '2')).toBeCloseTo(-0.003, 9);
  });

  it('fills in the one unknown pin of a net, but not two', () => {
    const e = newEditor();
    const [r1, r2, g] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0), add(e, 'ground', 5, 5)];
    const toR2 = wire(e, pin(r1, '2'), pin(r2, '1'));
    const toGround = wire(e, pin(r1, '2'), pin(g, 'gnd'));
    const one = flows(e, [[r1, '2', -0.004], [r2, '1', 0.001], [g, 'gnd', NaN]]);
    expect(one.get(toGround)).toBeCloseTo(0.003, 9);
    const two = flows(e, [[r1, '2', -0.004], [r2, '1', NaN], [g, 'gnd', NaN]]);
    expect(two.get(toGround)).toBeNaN();
    expect(two.get(toR2)).toBeNaN();
  });

  it('says nothing about a ring of wires, but still knows the wires that lead to it', () => {
    const e = newEditor();
    const [r1, r2, r3, r4] = [0, 10, 20, 30].map((x) => add(e, 'resistor', x, 0)) as [string, string, string, string];
    const ring = [wire(e, pin(r1, '2'), pin(r2, '1')), wire(e, pin(r2, '1'), pin(r3, '1')), wire(e, pin(r3, '1'), pin(r1, '2'))];
    const tail = wire(e, pin(r3, '1'), pin(r4, '1'));
    const f = flows(e, [[r1, '2', -0.006], [r2, '1', 0.002], [r3, '1', 0.003], [r4, '1', 0.001]]);
    for (const id of ring) expect(f.get(id)).toBeNaN();
    expect(f.get(tail)).toBeCloseTo(0.001, 9);
  });

  it('shows no current in a loose end', () => {
    const e = newEditor();
    const r = add(e, 'resistor', 0, 0);
    const loose = wire(e, pin(r, '2'), { at: { x: 8, y: 0 } });
    expect(flows(e, [[r, '2', 0]]).get(loose)).toBe(0);
  });
});
