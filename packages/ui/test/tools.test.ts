// What the keyboard does on the page: a pin that comes to rest on another pin is joined to it, as after a drag.
import type { SimLink } from '@anu/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '../src/app/editor.ts';
import { Live } from '../src/app/live.ts';
import { Tools } from '../src/circuit/tools.ts';
import { sceneOf } from '../src/logic/scene.ts';
import { add, defOf, newEditor, pin } from './helpers.ts';

vi.stubGlobal('requestAnimationFrame', () => 0);

const link: SimLink = { send: () => {}, listen: () => {} };
const paper = { scale: 20, middle: () => ({ x: 0, y: 0 }), toPage: () => ({ x: 0, y: 0 }), panBy: () => {}, keepInSight: () => {} };

let editor: Editor;
let tools: Tools;
let r1: string;
let r2: string;

/** The pins each wire joins, as text. */
const wires = (): string[] => [...editor.circuit.wires.values()].map((w) => [w.a, w.b].map((end) => ('part' in end ? `${end.part}.${end.pin}` : 'junction')).join(' to '));
const rest = (): void => void vi.advanceTimersByTime(1000);

beforeEach(() => {
  vi.useFakeTimers();
  editor = newEditor();
  // R1's pin 2 is at 2,0. R2's pin 1 is one square to the right of it.
  r1 = add(editor, 'resistor', 0, 0);
  r2 = add(editor, 'resistor', 5, 0);
  tools = new Tools(editor, new Live(link, editor), paper);
  editor.pick([r2]);
});

describe('pins that touch after a move without the mouse', () => {
  it('are joined when the part comes to rest after the arrow keys, in the same undo step', () => {
    tools.arrow({ x: -1, y: 0 });
    // Shown at once, done when the keys rest.
    expect(tools.resting.map((j) => j.at)).toEqual([{ x: 2, y: 0 }]);
    expect(wires()).toEqual([]);
    rest();
    expect(wires()).toEqual([`${r2}.1 to ${r1}.2`]);
    expect(tools.resting).toEqual([]);
    editor.doc.undo();
    expect(wires()).toEqual([]);
    expect(editor.circuit.parts.get(r2)).toMatchObject({ x: 5 });
  });

  it('are not joined while the part only passes by', () => {
    tools.arrow({ x: 0, y: 1 });
    tools.arrow({ x: -1, y: 0 });
    tools.arrow({ x: 0, y: -1 });
    tools.arrow({ x: 0, y: -1 });
    rest();
    expect(wires()).toEqual([]);
  });

  it('are not joined after an undo that came before the rest', () => {
    tools.arrow({ x: -1, y: 0 });
    editor.doc.undo();
    rest();
    expect(wires()).toEqual([]);
  });

  it('are joined before the next thing is picked', () => {
    tools.arrow({ x: -1, y: 0 });
    editor.pick([r1]);
    expect(wires()).toEqual([`${r2}.1 to ${r1}.2`]);
  });

  it('are joined after a turn and after a mirror', () => {
    // Turned a quarter around its middle at 3,2, R2's pin lands on R1's pin 2.
    editor.run('Move', { do: 'move', ids: [r2], by: { x: -3, y: 2 } });
    tools.turn();
    rest();
    expect(wires()).toHaveLength(1);
    expect(wires()[0]).toContain(`${r1}.2`);
    editor.doc.undo();
    expect(wires()).toEqual([]);

    // A knob standing upright has its middle pin on one side. Mirrored, that pin is on the other side, where a resistor waits.
    const knob = add(editor, 'potentiometer', 20, 0, { turn: 1 });
    const side = sceneOf(editor.circuit, defOf).pins.find((p) => p.part.id === knob && p.pin === 'w')!.at.x - 20;
    expect(Math.abs(side)).toBe(2);
    const waiting = add(editor, 'resistor', 20 - 2 * side, 0);
    editor.pick([knob]);
    tools.mirror();
    rest();
    expect(wires()).toEqual([`${knob}.w to ${waiting}.${side > 0 ? 2 : 1}`]);
  });

  it('are joined at once after a paste and after a duplicate, in the same undo step', () => {
    editor.pick([r1]);
    editor.copy();
    // The copy lands with its pin 1 on R1's pin 2.
    tools.paste(undefined, { x: 4, y: 0 });
    const [copy] = editor.picked;
    expect(wires()).toEqual([`${copy}.1 to ${r1}.2`]);
    editor.doc.undo();
    expect(wires()).toEqual([]);
    expect(editor.circuit.parts.size).toBe(2);

    // A copy of R2 two squares down and right, where a third resistor's pin waits.
    const r3 = add(editor, 'resistor', 11, 2);
    editor.pick([r2]);
    tools.duplicate();
    const [twin] = editor.picked;
    expect(wires()).toEqual([`${twin}.2 to ${r3}.1`]);
    editor.doc.undo();
    expect(editor.circuit.parts.has(twin!)).toBe(false);
    expect(wires()).toEqual([]);
  });

  it('never joins a pin to what it is joined to already', () => {
    editor.run('Join', { do: 'add-wire', from: pin(r2, '1'), to: pin(r1, '2') });
    tools.arrow({ x: -1, y: 0 });
    rest();
    expect(wires()).toHaveLength(1);
  });
});
