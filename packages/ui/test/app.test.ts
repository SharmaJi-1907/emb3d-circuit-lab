import { describe, expect, it } from 'vitest';
import { PARTS } from '@anu/parts';
import { keyName } from '../src/app/commands.ts';
import { buildExample, EXAMPLES, GROUPS } from '../src/app/examples.ts';
import { joinedTo, listWords, shownValue } from '../src/logic/describe.ts';
import { find } from '../src/logic/search.ts';
import { sceneOf } from '../src/logic/scene.ts';
import { filesOf, isId, netsOf, openFiles } from '@anu/document';
import { add, defOf, newEditor, pin, wire } from './helpers.ts';
import { tidy } from './tidy.ts';

describe('search', () => {
  it('finds parts by name and by other words, best first', () => {
    const names = (q: string): string[] => find(PARTS, q).map((p) => p.name);
    expect(names('res')[0]).toBe('Resistor');
    expect(names('lamp')).toContain('LED');
    expect(names('GND')[0]).toBe('Ground');
    expect(names('zzz')).toEqual([]);
    expect(names('').length).toBe(PARTS.length);
  });
});

describe('the circuit in words', () => {
  it('says what a pin is joined to', () => {
    const e = newEditor();
    const [v, r] = [add(e, 'battery', 0, 0), add(e, 'resistor', 6, 0)];
    wire(e, pin(v, 'plus'), pin(r, '1'));
    const nets = netsOf(e.circuit, defOf, 1);
    expect(joinedTo(e.circuit, defOf, nets, pin(v, 'plus'))).toEqual(['R1 pin 1']);
    expect(joinedTo(e.circuit, defOf, nets, pin(r, '1'))).toEqual(['V1 +']);
    expect(joinedTo(e.circuit, defOf, nets, pin(r, '2'))).toEqual([]);
    expect(shownValue(e.circuit.parts.get(r)!, defOf('resistor'))).toBe('1 kΩ');
    expect(listWords(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('keys', () => {
  const key = (k: string, more = {}): string => keyName({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });
  it('writes a key press the way commands name it', () => {
    expect(key('z', { ctrlKey: true })).toBe('Ctrl+Z');
    expect(key('Z', { ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+Z');
    expect(key('?', { shiftKey: true })).toBe('?');
    expect(key('Delete')).toBe('Delete');
    expect(key('N', { shiftKey: true })).toBe('Shift+N');
  });
});

describe('the examples', () => {
  it('are each in a group of the start page, with a program when there is a board', () => {
    const withBoard = (type: string): string[] => EXAMPLES.filter((x) => Object.values(x.parts).some((p) => p.type === type)).map((x) => x.id);
    const inGroup = (group: string): string[] => EXAMPLES.filter((x) => x.group === group).map((x) => x.id);
    expect(withBoard('arduino-uno')).toEqual(inGroup('arduino'));
    expect(withBoard('pico')).toEqual(inGroup('python'));
    for (const x of EXAMPLES) {
      const board = Object.values(x.parts).some((p) => defOf(p.type)?.board !== undefined);
      expect(x.code !== undefined, x.id).toBe(board);
      if (board) expect(x.code, x.id).toContain(x.group === 'python' ? 'while True:' : 'void loop()');
      expect(x.file, x.id).toBe(x.group === 'python' ? 'main.py' : undefined);
    }
    expect(new Set(EXAMPLES.map((x) => x.id)).size).toBe(EXAMPLES.length);
    expect(new Set(EXAMPLES.map((x) => x.name)).size).toBe(EXAMPLES.length);
    expect(GROUPS.map(([group]) => inGroup(group).length)).toEqual([4, 9, 2, 11, 2]);
  });
});

describe.each(EXAMPLES.map((x) => [x.name, x] as const))('example: %s', (_, example) => {
  it('is built in one step, with every pin joined and every wire along the grid', () => {
    const e = newEditor();
    expect(e.run('Example', buildExample(example))).not.toBeNull();
    expect(e.circuit.parts.size).toBe(Object.keys(example.parts).length);
    const scene = sceneOf(e.circuit, defOf);
    // A board is there for its pins to be used one by one. Every other pin is joined, or the example says that it is not.
    expect(scene.pins.filter((p) => !p.joined && defOf(p.part.type)?.board === undefined).map((p) => `${p.part.id}.${p.pin}`).sort()).toEqual([...(example.open ?? [])].sort());
    // An input that is left open would pick up anything.
    for (const name of example.open ?? []) {
      const [part = '', pin = ''] = name.split('.');
      expect(['output', 'passive'], name).toContain(defOf(example.parts[part]!.type)!.pins.find((p) => p.id === pin)!.role);
    }
    expect(e.sketch.get(example.file ?? 'sketch.ino')).toBe(example.code);
    expect(e.sketch.size).toBe(example.code === undefined ? 0 : 1);
    for (const { path } of scene.wires) expect(path.length).toBeGreaterThan(1);
    e.doc.undo();
    expect(e.circuit.parts.size).toBe(0);
    expect(e.sketch.size).toBe(0);
  });

  it('is the same after it was saved and opened again: nothing is left out, and nothing is reported', () => {
    // A project file keeps an id only when it is small letters and digits. Any other id would lose its part, and its wires with it.
    for (const id of Object.keys(example.parts)) expect(isId(id), `the id ${id}`).toBe(true);
    const e = newEditor();
    e.run('Example', buildExample(example));
    const opened = openFiles(filesOf(e.doc.project), defOf);
    expect(opened.problems).toEqual([]);
    expect(opened.readOnly).toBe(false);
    expect(opened.project.circuit).toEqual(e.circuit);
    expect(opened.project.circuit.parts.size).toBe(Object.keys(example.parts).length);
    expect(opened.project.circuit.wires.size).toBe(e.circuit.wires.size);
    expect(opened.project.sketch).toEqual(e.sketch);
  });

  it('can be read without doubt: no part on another, and no wire on another or over a pin it does not join', () => {
    const e = newEditor();
    e.run('Example', buildExample(example));
    const { doubts, crossings } = tidy(e.circuit);
    expect(doubts).toEqual([]);
    // The 555 has all its wires in one place.
    expect(crossings.length).toBeLessThanOrEqual(example.id === 'blinker' ? 8 : 4);
  });

  it('has no wire running over a part', () => {
    const e = newEditor();
    e.run('Example', buildExample(example));
    const { parts, wires } = sceneOf(e.circuit, defOf);
    for (const { path } of wires) {
      for (const { box, part } of parts) {
        for (let i = 0; i + 1 < path.length; i++) {
          const [a, b] = [path[i]!, path[i + 1]!];
          const over = Math.max(a.x, b.x) > box.left + 0.4 && Math.min(a.x, b.x) < box.right - 0.4 && Math.max(a.y, b.y) > box.top + 0.1 && Math.min(a.y, b.y) < box.bottom - 0.1;
          expect(over, `${part.label}`).toBe(false);
        }
      }
    }
  });
});
