import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyChanges, applySketch, benchPlaceOf, clipFromText, clipOf, clipToText, isSketchName, MAX_SKETCH_BYTES, MAX_SKETCH_FILE_BYTES, MAX_SKETCH_FILES, netsOf, plan, planFile,
  Refused, sketchNameOf, sketchPath, utf8Bytes, wirePath, type Command, type Doc, type Target,
  mainOf,
} from '../src/index.ts';
import { defOf } from '@anu/parts';
import { addPart, addWire, makeDoc, pin, plain } from './helpers.ts';

describe('parts', () => {
  it('numbers labels upwards and never uses a taken one', () => {
    const doc = makeDoc();
    const first = addPart(doc, 'resistor', 0, 0);
    addPart(doc, 'resistor', 0, 4);
    doc.run('Delete', { do: 'delete', ids: [first] });
    const third = addPart(doc, 'resistor', 0, 8);
    expect(doc.circuit.parts.get(third)!.label).toBe('R3');
  });

  it('refuses values that are out of range, and changes nothing', () => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    const before = doc.circuit;
    for (const value of [0, -5, Infinity, NaN, 'big'])
      expect(() => doc.run('Set', { do: 'set-prop', part: r, key: 'ohms', value })).toThrow(Refused);
    expect(() => doc.run('Set', { do: 'set-prop', part: r, key: 'nonsense', value: 1 })).toThrow(Refused);
    expect(() => doc.run('Add', { do: 'add-part', type: 'resistor', at: { x: 0.5, y: 0 } })).toThrow(Refused);
    expect(() => doc.run('Add', { do: 'add-part', type: 'no-such', at: { x: 0, y: 0 } })).toThrow(Refused);
    expect(doc.circuit).toBe(before);
  });

  it('gives a part another ID when the one asked for could not be read back from a file', () => {
    const doc = makeDoc();
    for (const id of ['Lamp 1', '../x', '', 'a'.repeat(33)]) {
      const made = doc.run('Add', { do: 'add-part', type: 'resistor', at: { x: 0, y: 0 }, id }).find((c) => c.table === 'parts')!.id;
      expect(made).toMatch(/^[a-z0-9]{1,32}$/);
    }
    expect(doc.run('Add', { do: 'add-part', type: 'resistor', at: { x: 0, y: 0 }, id: 'lamp1' }).find((c) => c.table === 'parts')!.id).toBe('lamp1');
  });

  it('keeps labels unique', () => {
    const doc = makeDoc();
    const a = addPart(doc, 'resistor', 0, 0);
    addPart(doc, 'resistor', 0, 4);
    expect(() => doc.run('Name', { do: 'set-label', part: a, label: 'R2' })).toThrow('already called R2');
    expect(() => doc.run('Name', { do: 'set-label', part: a, label: '  ' })).toThrow(Refused);
  });
});

describe('wires', () => {
  it('a wire dropped on another wire joins it with a junction', () => {
    const doc = makeDoc();
    const [r1, r2, r3] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'resistor', 10, 0), addPart(doc, 'resistor', 5, 6, { turn: 1 })];
    const wire = addWire(doc, pin(r1, '2'), pin(r2, '1'));
    doc.run('Wire', { do: 'add-wire', from: pin(r3, '1'), to: { wire, at: { x: 5, y: 0 } } });
    expect(doc.circuit.junctions.size).toBe(1);
    expect(doc.circuit.wires.size).toBe(3);
    const nets = netsOf(doc.circuit, defOf, 1);
    expect(nets.of(pin(r1, '2'))).toBe(nets.of(pin(r3, '1')));
    expect(nets.of(pin(r1, '2'))).toBe(nets.of(pin(r2, '1')));
    expect(nets.of(pin(r1, '1'))).not.toBe(nets.of(pin(r1, '2')));
  });

  it('removing the branch joins the two halves again, in the same place', () => {
    const doc = makeDoc();
    const [r1, r2, r3] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'resistor', 10, 3), addPart(doc, 'resistor', 5, 9, { turn: 1 })];
    const wire = addWire(doc, pin(r1, '2'), pin(r2, '1'));
    const path = wirePath(doc.circuit, defOf, doc.circuit.wires.get(wire)!);
    doc.run('Wire', { do: 'add-wire', from: pin(r3, '1'), to: { wire, at: { x: 5, y: 0 } } });
    doc.run('Delete', { do: 'delete', ids: [r3] });
    expect(doc.circuit.junctions.size).toBe(0);
    expect([...doc.circuit.wires.keys()]).toEqual([wire]);
    expect(wirePath(doc.circuit, defOf, doc.circuit.wires.get(wire)!)).toEqual(path);
  });

  it('refuses a wire to itself and a second wire between the same two places', () => {
    const doc = makeDoc();
    const [r1, r2] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'resistor', 10, 0)];
    addWire(doc, pin(r1, '2'), pin(r2, '1'));
    expect(() => addWire(doc, pin(r1, '1'), pin(r1, '1'))).toThrow(Refused);
    expect(() => addWire(doc, pin(r2, '1'), pin(r1, '2'))).toThrow('already joined');
    expect(() => addWire(doc, pin(r1, '9'), pin(r2, '1'))).toThrow(Refused);
  });

  it('refuses to join a wire to itself, in both directions, with the same words', () => {
    const doc = makeDoc();
    const wire = addWire(doc, { at: { x: 2, y: 0 } }, { at: { x: 18, y: 0 } });
    const [near, far] = [{ wire, at: { x: 5, y: 0 } }, { wire, at: { x: 10, y: 0 } }];
    for (const [from, to] of [[near, far], [far, near]] as const)
      expect(() => doc.run('Wire', { do: 'add-wire', from, to })).toThrow('Both ends are on the same wire.');
  });

  it('wires stay joined when a part is moved, turned and mirrored', () => {
    const doc = makeDoc();
    const [r1, r2] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'resistor', 10, 0)];
    const wire = addWire(doc, pin(r1, '2'), pin(r2, '1'));
    doc.run('Move', { do: 'move', ids: [r2], by: { x: 3, y: 7 } });
    doc.run('Turn', { do: 'turn', ids: [r2] });
    doc.run('Mirror', { do: 'mirror', ids: [r2] });
    const path = wirePath(doc.circuit, defOf, doc.circuit.wires.get(wire)!);
    expect(path[0]).toEqual({ x: 2, y: 0 });
    expect(path.at(-1)).toEqual({ x: 13, y: 5 });
  });

  it('turning four times, or mirroring twice, changes nothing', () => {
    const doc = makeDoc();
    const ids = [addPart(doc, 'led', 0, 0), addPart(doc, 'battery', 6, 4), addPart(doc, 'resistor', 2, 9, { turn: 1 })];
    const before = plain(doc);
    for (let i = 0; i < 4; i++) doc.run('Turn', { do: 'turn', ids });
    expect(plain(doc)).toEqual(before);
    for (let i = 0; i < 2; i++) doc.run('Mirror', { do: 'mirror', ids });
    expect(plain(doc)).toEqual(before);
  });

  it('mirroring puts every pin at its mirror image, whichever way the part was turned', () => {
    for (const turn of [0, 1, 2, 3] as const) {
      const doc = makeDoc();
      const id = addPart(doc, 'led', 3, 1, { turn });
      const other = addPart(doc, 'ground', 9, 1);
      const wires = [addWire(doc, pin(id, 'a'), pin(other, 'gnd')), addWire(doc, pin(id, 'k'), pin(other, 'gnd'))];
      const pins = (): number[][] => wires.map((w) => wirePath(doc.circuit, defOf, doc.circuit.wires.get(w)!)[0]!).map((p) => [p.x, p.y]);
      const before = pins();
      doc.run('Mirror', { do: 'mirror', ids: [id] });
      expect(pins()).toEqual(before.map(([x, y]) => [6 - x!, y]));
    }
  });
});

describe('copy and paste', () => {
  it('brings the wires between the copied parts, with new IDs and labels', () => {
    const doc = makeDoc();
    const [r1, r2, led] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'resistor', 10, 0), addPart(doc, 'led', 20, 0)];
    addWire(doc, pin(r1, '2'), pin(r2, '1'));
    addWire(doc, pin(r2, '2'), pin(led, 'a'));
    const clip = clipFromText(clipToText(clipOf(doc.circuit, new Set([r1, r2]))), defOf)!;
    doc.run('Paste', { do: 'paste', clip, by: { x: 0, y: 5 } });
    expect(doc.circuit.parts.size).toBe(5);
    expect(doc.circuit.wires.size).toBe(3);
    expect([...doc.circuit.parts.values()].map((p) => p.label).sort()).toEqual(['LED1', 'R1', 'R2', 'R3', 'R4']);
  });

  it('gives every pasted part a name of its own, quickly', () => {
    const doc = makeDoc();
    doc.run('Add', Array.from({ length: 2000 }, (_, i) => ({ do: 'add-part', type: 'resistor', at: { x: 0, y: i } }) as const));
    const clip = clipOf(doc.circuit, new Set(doc.circuit.parts.keys()));
    const start = process.cpuUsage();
    doc.run('Paste', { do: 'paste', clip, by: { x: 5, y: 0 } });
    expect(process.cpuUsage(start).user / 1e6).toBeLessThan(1.5);
    expect(new Set([...doc.circuit.parts.values()].map((p) => p.label)).size).toBe(4000);
  }, 30_000);

  it('takes nothing from text that is not ours', () => {
    for (const text of ['', 'hello', '{}', '[]', 'null', '{"format":"anu-clip"}']) expect(clipFromText(text, defOf)).toBeNull();
  });
});

describe('undo', () => {
  it('makes one step of many commands, and of a slider being dragged', () => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    for (const value of [10, 20, 30]) doc.run('Resistance', { do: 'set-prop', part: r, key: 'ohms', value }, `ohms ${r}`);
    doc.undo();
    expect(doc.circuit.parts.get(r)!.props).toEqual({});
    doc.redo();
    expect(doc.circuit.parts.get(r)!.props).toEqual({ ohms: 30 });
  });

  it('puts a deleted part back in its old place among the parts, which is the order the breadboard goes by', () => {
    const doc = makeDoc();
    const ids = [addPart(doc, 'battery', 0, 0), addPart(doc, 'resistor', 6, 0), addPart(doc, 'led', 12, 0), addPart(doc, 'resistor', 18, 0)];
    doc.run('Delete', { do: 'delete', ids: [ids[1]!, ids[2]!] });
    doc.undo();
    expect([...doc.circuit.parts.keys()]).toEqual(ids);
    doc.redo();
    doc.undo();
    expect([...doc.circuit.parts.keys()]).toEqual(ids);
  });

  it('does nothing at all when one of several commands is refused', () => {
    const doc = makeDoc();
    const before = doc.circuit;
    expect(() => doc.run('Two', [{ do: 'add-part', type: 'led', at: { x: 0, y: 0 } }, { do: 'add-part', type: 'no', at: { x: 0, y: 0 } }])).toThrow();
    expect(doc.circuit).toBe(before);
    expect(doc.undoName).toBeUndefined();
  });

  it('knows whether there is something to save', () => {
    const doc = makeDoc();
    expect(doc.dirty).toBe(false);
    addPart(doc, 'led', 0, 0);
    expect(doc.dirty).toBe(true);
    doc.beginSave()();
    addPart(doc, 'led', 0, 4);
    doc.undo();
    expect(doc.dirty).toBe(false);
    doc.undo();
    expect(doc.dirty).toBe(true);
    addPart(doc, 'led', 0, 8); // the saved state can no longer be reached
    doc.undo();
    expect(doc.dirty).toBe(true);
  });

  it('knows what is on disk when the user goes on working during a save', () => {
    const doc = makeDoc();
    addPart(doc, 'led', 0, 0);
    const written = doc.beginSave();
    addPart(doc, 'led', 0, 4);
    written();
    expect(doc.dirty).toBe(true);
    doc.undo();
    expect(doc.dirty).toBe(false);
  });

  it('does not call a state saved when the user undid it and did something else during the save', () => {
    const doc = makeDoc();
    addPart(doc, 'led', 0, 0);
    const written = doc.beginSave();
    doc.undo();
    addPart(doc, 'resistor', 0, 0);
    written();
    expect(doc.dirty).toBe(true);
    doc.undo();
    expect(doc.dirty).toBe(true);
  });

  it('a slider dragged on after a save is a new step, so the save stays correct', () => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    doc.run('Resistance', { do: 'set-prop', part: r, key: 'ohms', value: 10 }, 'k');
    doc.beginSave()();
    doc.run('Resistance', { do: 'set-prop', part: r, key: 'ohms', value: 20 }, 'k');
    expect(doc.dirty).toBe(true);
    doc.undo();
    expect(doc.dirty).toBe(false);
    expect(doc.circuit.parts.get(r)!.props).toEqual({ ohms: 10 });
  });
});

/** Names that look right, but that Windows or the build keeps for itself. */
const TAKEN: readonly unknown[] = ['sketch.ino.cpp', 'Sketch.INO.cpp', 'con.h', 'CON.ino', 'nul.tar.h', 'com1.cpp', 'LPT9.c'];
/** Names nobody may give a code file: they lead out of the folder, hide, or cannot exist on every system. */
const HOSTILE: readonly unknown[] = [
  '../x.ino', 'a/b.h', 'a\\b.h', '/x.ino', '.hidden.h', '.ino', 'x.INO', 'x.Cpp', 'x.ino ', ' x.ino', 'x .ino', 'x.ino\0', 'x\0.ino', 'x.ino\n', 'x..h', 'x.txt', 'x',
  'x.s', 'x.PY', 'x.pyc', 'x.rlib', '', `${'a'.repeat(60)}.ino`, ...TAKEN, '__proto__', 'é.h', '-x.h', 42, null, undefined, ['x.ino'], { toString: () => 'x.ino' },
];

describe('places on the breadboard', () => {
  const hole = { board: 0, col: 12, row: 'f', turn: 1 } as const;

  it('are set, changed and taken away in one undo step each, and never touch what is joined', () => {
    const doc = makeDoc();
    const [r, led] = [addPart(doc, 'resistor', 0, 0), addPart(doc, 'led', 8, 0)];
    addWire(doc, pin(r, '2'), pin(led, 'a'));
    const { parts, wires } = doc.circuit;
    doc.run('Move on the breadboard', { do: 'place-on-bench', part: r, place: hole });
    doc.run('Move on the breadboard', { do: 'place-on-bench', part: led, place: { x: -80.5, y: 40, turn: 0 } });
    expect([...doc.circuit.bench]).toEqual([[r, hole], [led, { x: -80.5, y: 40, turn: 0 }]]);
    expect([doc.circuit.parts, doc.circuit.wires]).toEqual([parts, wires]);
    // The same place again is no step.
    expect(doc.run('Move on the breadboard', { do: 'place-on-bench', part: r, place: { ...hole } })).toEqual([]);
    doc.run('Tidy up the breadboard', { do: 'tidy-bench' });
    expect(doc.circuit.bench.size).toBe(0);
    doc.undo();
    expect(doc.circuit.bench.size).toBe(2);
    doc.run('Put back', { do: 'place-on-bench', part: r, place: null });
    expect([...doc.circuit.bench.keys()]).toEqual([led]);
    doc.undo();
    doc.undo();
    expect([...doc.circuit.bench]).toEqual([[r, hole]]);
  });

  it('go with their part when it is deleted, and come back with it', () => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    doc.run('Move on the breadboard', { do: 'place-on-bench', part: r, place: hole });
    doc.run('Delete', { do: 'delete', ids: [r] });
    expect(doc.circuit.bench.size).toBe(0);
    doc.undo();
    expect(doc.circuit.bench.get(r)).toEqual(hole);
  });

  it('are not copied: a pasted part is put where Anu finds room', () => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    doc.run('Move on the breadboard', { do: 'place-on-bench', part: r, place: hole });
    doc.run('Paste', { do: 'paste', clip: clipFromText(clipToText(clipOf(doc.circuit, new Set([r]))), defOf)!, by: { x: 2, y: 2 } });
    expect([doc.circuit.parts.size, [...doc.circuit.bench.keys()]]).toEqual([2, [r]]);
  });

  it.each([
    ['a column that is not there', { board: 0, col: 64, row: 'a', turn: 0 }],
    ['a row that is not there', { board: 0, col: 1, row: 'k', turn: 0 }],
    ['half a hole', { board: 0, col: 1.5, row: 'a', turn: 0 }],
    ['a breadboard too many', { board: 8, col: 1, row: 'a', turn: 0 }],
    ['a turn that is none', { board: 0, col: 1, row: 'a', turn: 4 }],
    ['off the table', { x: 1e9, y: 0, turn: 0 }],
    ['not a number', { x: NaN, y: 0, turn: 0 }],
    ['half a place', { board: 0, turn: 0 }],
  ])('refuse %s, and a part that is not there', (_name, place) => {
    const doc = makeDoc();
    const r = addPart(doc, 'resistor', 0, 0);
    expect(() => doc.run('Move', { do: 'place-on-bench', part: r, place: place as never })).toThrow(Refused);
    expect(() => doc.run('Move', { do: 'place-on-bench', part: 'nobody', place: hole })).toThrow(Refused);
    expect(doc.circuit.bench.size).toBe(0);
  });
});

describe('code file names', () => {
  it.each(['sketch.ino', 'pins.h', 'a.c', 'My_File-2.cpp', 'lib.v2.h', '_x.h', '9.ino', 'console.h', 'com10.h', `${'a'.repeat(59)}.ino`])('takes %s', (name) => {
    expect(isSketchName(name)).toBe(true);
    expect(sketchNameOf(sketchPath(name))).toBe(name);
  });

  it.each(HOSTILE.map((name) => [name]))('refuses %j', (name) => {
    expect(isSketchName(name)).toBe(false);
    if (typeof name === 'string') expect(sketchNameOf(`sketch/${name}`)).toBeUndefined();
  });

  it('says why a name is refused that looks right', () => {
    for (const name of ['con.h', 'sketch.ino.cpp']) expect(() => planFile(new Map([['sketch.ino', '']]), { do: 'add-file', name, text: '' }), name).toThrow(`The name ${name} is kept for Windows or for the build itself.`);
    expect(() => planFile(new Map([['sketch.ino', '']]), { do: 'add-file', name: 'a b.h', text: '' })).toThrow('A file name needs letters');
  });

  it('finds a code file only right inside the code folder', () => {
    for (const path of ['sketch.ino', 'Sketch/x.ino', 'sketch\\x.ino', 'sketch//x.ino', 'sketch/', 'sketch', 'other/x.ino', 'sketch/sketch/x.ino'])
      expect(sketchNameOf(path)).toBeUndefined();
  });
});

describe('code', () => {
  const MAIN = 'void setup() {}\nvoid loop() {}\n';
  const withCode = (): Doc => {
    const doc = makeDoc();
    doc.run('New file', { do: 'add-file', name: 'sketch.ino', text: MAIN });
    return doc;
  };
  const names = (doc: Doc): string[] => [...doc.sketch.keys()];
  /** Refused with these words, and nothing changed. */
  const refused = (doc: Doc, command: Command, words: string | RegExp): void => {
    const [sketch, undo] = [doc.sketch, doc.undoName];
    expect(() => doc.run('Try', command)).toThrow(Refused);
    expect(() => doc.run('Try', command)).toThrow(words);
    expect(doc.sketch).toBe(sketch);
    expect(doc.undoName).toBe(undo);
  };

  it('begins with a main file, and keeps the files sorted by name', () => {
    const doc = makeDoc();
    expect(doc.sketch.size).toBe(0);
    refused(doc, { do: 'add-file', name: 'pins.h' }, 'first code file has to be the main file: sketch.ino, main.c');
    doc.run('New file', { do: 'add-file', name: 'sketch.ino' });
    expect(doc.sketch.get('sketch.ino')).toBe('');
    doc.run('New file', { do: 'add-file', name: 'pins.h', text: '#define LED 13\n' });
    doc.run('New file', { do: 'add-file', name: 'Motor.cpp' });
    expect(names(doc)).toEqual(['Motor.cpp', 'pins.h', 'sketch.ino']);
    expect(doc.sketch.get('pins.h')).toBe('#define LED 13\n');
  });

  it.each(['main.c', 'main.cpp', 'main.S', 'main.py', 'main.rs'])('may begin with %s, which then stays the main file', (main) => {
    const doc = makeDoc();
    doc.run('New file', { do: 'add-file', name: main });
    doc.run('New file', { do: 'add-file', name: 'helper.h' });
    expect(mainOf(doc.sketch.keys())).toBe(main);
    refused(doc, { do: 'rename-file', name: main, to: 'other.h' }, `${main} is the main file and keeps its name`);
    refused(doc, { do: 'delete-file', name: main }, `${main} is the main file. Delete the other files first`);
    // Another main file would quietly change what the whole program is.
    refused(doc, { do: 'add-file', name: 'sketch.ino' }, `This program begins with ${main}`);
    refused(doc, { do: 'rename-file', name: 'helper.h', to: 'sketch.ino' }, `This program begins with ${main}`);
  });

  it('keeps sketch.ino as the main file when a main.cpp stands beside it', () => {
    const doc = withCode();
    doc.run('New file', { do: 'add-file', name: 'main.cpp' });
    expect(mainOf(doc.sketch.keys())).toBe('sketch.ino');
  });

  it.each(HOSTILE.map((name) => [name]))('refuses to call a file %j', (name) => {
    const why = TAKEN.includes(name) ? 'is kept for Windows or for the build itself' : 'A file name needs';
    const doc = withCode();
    doc.run('New file', { do: 'add-file', name: 'old.h' });
    refused(doc, { do: 'add-file', name: name as string }, why);
    refused(doc, { do: 'rename-file', name: 'old.h', to: name as string }, why);
    for (const command of [{ do: 'set-file', name: name as string, text: '' }, { do: 'delete-file', name: name as string }, { do: 'rename-file', name: name as string, to: 'new.h' }] as const)
      refused(doc, command, 'no longer there');
    expect(({} as Record<string, unknown>)['sketch.ino']).toBeUndefined();
  });

  it('takes two names that differ only in capital letters for one file', () => {
    const doc = withCode();
    doc.run('New file', { do: 'add-file', name: 'Pins.h' });
    doc.run('New file', { do: 'add-file', name: 'motor.h' });
    refused(doc, { do: 'add-file', name: 'pins.h' }, 'already a file called Pins.h');
    refused(doc, { do: 'add-file', name: 'SKETCH.ino' }, 'already a file called sketch.ino');
    refused(doc, { do: 'rename-file', name: 'motor.h', to: 'PINS.h' }, 'already a file called Pins.h');
    // Its own name in other letters is no other file.
    doc.run('Rename', { do: 'rename-file', name: 'Pins.h', to: 'pins.h' });
    expect(names(doc)).toEqual(['motor.h', 'pins.h', 'sketch.ino']);
  });

  it('changes, renames and deletes a file, and undoes each', () => {
    const doc = withCode();
    doc.run('New file', { do: 'add-file', name: 'pins.h', text: 'one' });
    doc.run('Type', { do: 'set-file', name: 'pins.h', text: '' });
    expect(doc.sketch.get('pins.h')).toBe('');
    doc.run('Rename', { do: 'rename-file', name: 'pins.h', to: 'board.h' });
    expect([...doc.sketch]).toEqual([['board.h', ''], ['sketch.ino', MAIN]]);
    doc.run('Delete', { do: 'delete-file', name: 'board.h' });
    expect(names(doc)).toEqual(['sketch.ino']);
    doc.undo();
    expect([...doc.sketch]).toEqual([['board.h', ''], ['sketch.ino', MAIN]]);
    doc.undo();
    // An empty file is still a file.
    expect([...doc.sketch]).toEqual([['pins.h', ''], ['sketch.ino', MAIN]]);
    doc.undo();
    expect(doc.sketch.get('pins.h')).toBe('one');
    doc.undo();
    doc.undo();
    expect(doc.sketch.size).toBe(0);
    while (doc.redo());
    expect(names(doc)).toEqual(['sketch.ino']);
  });

  it('keeps sketch.ino: it has one name, and it goes last', () => {
    const doc = withCode();
    doc.run('New file', { do: 'add-file', name: 'pins.h' });
    refused(doc, { do: 'rename-file', name: 'sketch.ino', to: 'main.ino' }, 'keeps its name');
    refused(doc, { do: 'delete-file', name: 'sketch.ino' }, 'Delete the other files first');
    refused(doc, { do: 'rename-file', name: 'pins.h', to: 'sketch.ino' }, 'already a file called sketch.ino');
    doc.run('Delete', [{ do: 'delete-file', name: 'pins.h' }, { do: 'delete-file', name: 'sketch.ino' }]);
    expect(doc.sketch.size).toBe(0);
  });

  it('refuses what is not there, and code that is not text', () => {
    const doc = withCode();
    refused(doc, { do: 'set-file', name: 'gone.h', text: '' }, 'no longer there');
    refused(doc, { do: 'rename-file', name: 'gone.h', to: 'new.h' }, 'no longer there');
    refused(doc, { do: 'delete-file', name: 'gone.h' }, 'no longer there');
    refused(doc, { do: 'set-file', name: 'sketch.ino', text: 7 as unknown as string }, 'has to be text');
    refused(doc, { do: 'add-file', name: 'pins.h', text: {} as unknown as string }, 'has to be text');
  });

  it('makes no undo step when nothing changes', () => {
    const doc = withCode();
    const undo = doc.undoName;
    expect(doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: MAIN })).toEqual([]);
    expect(doc.run('Rename', { do: 'rename-file', name: 'sketch.ino', to: 'sketch.ino' })).toEqual([]);
    expect(doc.undoName).toBe(undo);
  });

  it('limits how many files there are and how big they get, counted as they are stored', () => {
    const doc = withCode();
    const full = 'x'.repeat(MAX_SKETCH_FILE_BYTES);
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: full });
    refused(doc, { do: 'set-file', name: 'sketch.ino', text: `${full}x` }, 'sketch.ino is too big');
    // Fewer characters, but more bytes on disk.
    const wide = '€'.repeat(MAX_SKETCH_FILE_BYTES / 2);
    expect(utf8Bytes(wide)).toBeGreaterThan(MAX_SKETCH_FILE_BYTES);
    refused(doc, { do: 'add-file', name: 'wide.h', text: wide }, 'wide.h is too big');
    for (let i = 1; i < MAX_SKETCH_BYTES / MAX_SKETCH_FILE_BYTES; i++) doc.run('New file', { do: 'add-file', name: `f${i}.h`, text: full });
    refused(doc, { do: 'add-file', name: 'last.h', text: 'x' }, 'All the code files together');
    // Taking away is always possible, and an empty file takes no room.
    doc.run('New file', { do: 'add-file', name: 'last.h' });
    doc.run('Delete', { do: 'delete-file', name: 'f1.h' });
    const small = withCode();
    for (let i = 1; i < MAX_SKETCH_FILES; i++) small.run('New file', { do: 'add-file', name: `f${i}.h` });
    refused(small, { do: 'add-file', name: 'more.h' }, `${MAX_SKETCH_FILES} code files at most`);
    small.run('Rename', { do: 'rename-file', name: 'f1.h', to: 'more.h' });
    expect(small.sketch.size).toBe(MAX_SKETCH_FILES);
  });

  it('makes one undo step of typing, and knows whether there is code to save', () => {
    const doc = makeDoc();
    expect(doc.dirty).toBe(false);
    doc.run('New file', { do: 'add-file', name: 'sketch.ino' });
    expect(doc.dirty).toBe(true);
    doc.beginSave()();
    for (const text of ['v', 'vo', 'voi', 'void']) doc.run('Type', { do: 'set-file', name: 'sketch.ino', text }, 'type sketch.ino');
    expect(doc.dirty).toBe(true);
    doc.undo();
    expect(doc.sketch.get('sketch.ino')).toBe('');
    expect(doc.dirty).toBe(false);
    doc.redo();
    expect(doc.sketch.get('sketch.ino')).toBe('void');
    // Typed back to what it was: nothing is left of the step.
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: 'x' }, 'again');
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: 'void' }, 'again');
    expect(doc.sketch.get('sketch.ino')).toBe('void');
  });

  it('changes the circuit and the code together or not at all, and tells who listens', () => {
    const doc = withCode();
    const [circuit, sketch] = [doc.circuit, doc.sketch];
    expect(() => doc.run('Both', [{ do: 'add-part', type: 'led', at: { x: 0, y: 0 } }, { do: 'add-file', name: 'bad name.h' }])).toThrow(Refused);
    expect(() => doc.run('Both', [{ do: 'add-file', name: 'pins.h' }, { do: 'add-part', type: 'no-such', at: { x: 0, y: 0 } }])).toThrow(Refused);
    expect([doc.circuit, doc.sketch]).toEqual([circuit, sketch]);
    const told: string[][] = [];
    doc.watch((changes) => told.push(changes.map((c) => c.table)));
    doc.run('Both', [{ do: 'add-part', type: 'led', at: { x: 0, y: 0 } }, { do: 'add-file', name: 'pins.h', text: 'a' }, { do: 'set-file', name: 'pins.h', text: 'b' }]);
    expect(told).toEqual([['parts', 'sketch']]);
    expect([doc.circuit.parts.size, doc.sketch.get('pins.h')]).toEqual([1, 'b']);
    doc.undo();
    expect([doc.circuit.parts.size, doc.sketch.has('pins.h')]).toEqual([0, false]);
  });

  it('leaves the circuit untouched when only code changes, and the code when only the circuit does', () => {
    const doc = withCode();
    const circuit = doc.circuit;
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: 'new' });
    doc.undo();
    doc.redo();
    expect(doc.circuit).toBe(circuit);
    const sketch = doc.sketch;
    addPart(doc, 'led', 0, 0);
    doc.undo();
    expect(doc.sketch).toBe(sketch);
    // The drawing tools plan and preview with any command: one for the code changes nothing in a circuit.
    expect(plan(circuit, { do: 'delete-file', name: 'sketch.ino' }, defOf, () => 'x')).toEqual([]);
    const changes = planFile(sketch, { do: 'delete-file', name: 'sketch.ino' });
    expect(applyChanges(circuit, changes)).toBe(circuit);
    expect(applySketch(sketch, changes).size).toBe(0);
  });

  it('keeps a file apart from a part that asks for the name of the file as its ID', () => {
    const doc = withCode();
    doc.run('Both', [{ do: 'add-part', type: 'led', at: { x: 0, y: 0 }, id: 'pins.h' }, { do: 'add-file', name: 'pins.h', text: 'code' }]);
    // A file name has a dot and an ID never does, so the part gets an ID of its own.
    expect([...doc.circuit.parts.values()].map((p) => [p.type, p.id === 'pins.h'])).toEqual([['led', false]]);
    expect(doc.sketch.get('pins.h')).toBe('code');
    doc.undo();
    expect([doc.circuit.parts.size, doc.sketch.has('pins.h')]).toEqual([0, false]);
  });
});

/** Any command at all, on things that are and are not there. */
const small = fc.integer({ min: -12, max: 12 });
const point = fc.record({ x: small, y: small });
const pick = fc.nat({ max: 200 });
const step = fc.oneof(
  { weight: 4, arbitrary: fc.record({ k: fc.constant('part'), a: pick, p: point, t: fc.constantFrom(0, 1, 2, 3) }) },
  { weight: 6, arbitrary: fc.record({ k: fc.constant('wire'), a: pick, b: pick, c: pick, p: point }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constantFrom('delete', 'move', 'turn', 'mirror', 'paste'), a: pick, b: pick, p: point }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constantFrom('probe', 'prop', 'bends'), a: pick, b: pick, p: point }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constantFrom('place', 'tidy'), a: pick, b: pick, p: point, t: fc.constantFrom(0, 1, 2, 3) }) },
  { weight: 4, arbitrary: fc.record({ k: fc.constantFrom('add-file', 'set-file', 'rename-file', 'delete-file'), a: pick, b: pick }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constantFrom('undo', 'redo') }) },
) as fc.Arbitrary<{ k: string; a?: number; b?: number; c?: number; p?: { x: number; y: number }; t?: 0 | 1 | 2 | 3 }>;

function attempt(doc: ReturnType<typeof makeDoc>, s: { k: string; a?: number; b?: number; c?: number; p?: { x: number; y: number }; t?: 0 | 1 | 2 | 3 }): void {
  const { a = 0, b = 0, c = 0, p = { x: 0, y: 0 } } = s;
  const of = <T>(items: Iterable<T>, n: number): T | undefined => [...items][n % Math.max(1, [...items].length)];
  const target = (n: number): Target => {
    const wire = of(doc.circuit.wires.values(), n);
    if (n % 4 === 0 && wire) return { wire: wire.id, at: of(wirePath(doc.circuit, defOf, wire), b)! };
    const part = of(doc.circuit.parts.values(), n);
    if (n % 4 === 1 || !part) return { at: p };
    return { part: part.id, pin: of(defOf(part.type)!.pins, c)!.id };
  };
  const everything = [...doc.circuit.parts.keys(), ...doc.circuit.wires.keys(), ...doc.circuit.junctions.keys(), ...doc.circuit.probes.keys()];
  const ids = [of(everything, a), of(everything, b)].filter((id) => id !== undefined);
  // A few good names, two that differ only in capitals, and one that is not allowed.
  const fileNames = ['sketch.ino', 'pins.h', 'Pins.h', 'motor.cpp', 'util.c', '../evil.ino'];
  const file = (n: number): string => (n % 3 ? of(doc.sketch.keys(), n) : undefined) ?? fileNames[n % fileNames.length]!;
  const commands: Record<string, () => Command> = {
    part: () => ({ do: 'add-part', type: ['resistor', 'led', 'battery', 'ground', 'capacitor'][a % 5]!, at: p, turn: s.t ?? 0 }),
    wire: () => ({ do: 'add-wire', from: target(a), to: target(b), bends: c % 3 ? [] : [p] }),
    delete: () => ({ do: 'delete', ids }),
    move: () => ({ do: 'move', ids, by: p }),
    turn: () => ({ do: 'turn', ids }),
    mirror: () => ({ do: 'mirror', ids }),
    paste: () => ({ do: 'paste', clip: clipOf(doc.circuit, new Set(ids)), by: p }),
    probe: () => ({ do: 'set-probe', channel: a % 2 ? 1 : 2, at: b % 5 ? (target(b * 4 + 2) as { part: string; pin: string }) : null }),
    prop: () => ({ do: 'set-prop', part: ids[0] ?? '', key: 'ohms', value: b + 1 }),
    bends: () => ({ do: 'set-bends', wire: ids[0] ?? '', bends: [p] }),
    // On something that may not be a part, in holes, beside the breadboard, off it, or back to automatic.
    place: () => ({ do: 'place-on-bench', part: ids[0] ?? '', place: [{ board: 0, col: b % 70, row: 'abcdefghijk'[a % 11]!, turn: s.t ?? 0 }, { x: p.x * 9.5, y: p.y * 300, turn: s.t ?? 0 }, null][c % 3 === 2 ? 2 : a % 2]! }),
    tidy: () => ({ do: 'tidy-bench' }),
    'add-file': () => ({ do: 'add-file', name: fileNames[a % fileNames.length]!, ...(b % 2 ? { text: `text ${b}` } : {}) }),
    'set-file': () => ({ do: 'set-file', name: file(a), text: b % 4 ? `text ${b % 7}` : '' }),
    'rename-file': () => ({ do: 'rename-file', name: file(a), to: fileNames[b % fileNames.length]! }),
    'delete-file': () => ({ do: 'delete-file', name: file(a) }),
  };
  if (s.k === 'undo') doc.undo();
  else if (s.k === 'redo') doc.redo();
  else {
    try {
      doc.run(s.k, commands[s.k]!());
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
    }
  }
}

/** What must be true of every circuit, whatever was done to it. */
function sound(doc: ReturnType<typeof makeDoc>): void {
  const { parts, wires, junctions, probes, bench } = doc.circuit;
  for (const [id, place] of bench) expect([parts.has(id), benchPlaceOf(place)]).toEqual([true, place]);
  const all = [...parts.keys(), ...wires.keys(), ...junctions.keys(), ...probes.keys()];
  expect(new Set(all).size).toBe(all.length);
  expect(new Set([...parts.values()].map((p) => p.label)).size).toBe(parts.size);
  const used = new Set<string>();
  for (const w of wires.values()) {
    const path = wirePath(doc.circuit, defOf, w);
    if (JSON.stringify(w.a) === JSON.stringify(w.b)) throw new Error(`wire ${w.id} goes to itself`);
    for (const e of [w.a, w.b]) if ('junction' in e) used.add(e.junction);
    path.forEach((q, i) => i && expect(q.x === path[i - 1]!.x || q.y === path[i - 1]!.y).toBe(true));
    for (const e of [w.a, w.b]) expect('junction' in e ? junctions.has(e.junction) : parts.has(e.part)).toBe(true);
  }
  for (const id of junctions.keys()) expect(used.has(id)).toBe(true);
  for (const p of probes.values()) expect('junction' in p.at ? junctions.has(p.at.junction) : parts.has(p.at.part)).toBe(true);
  expect(probes.size).toBeLessThanOrEqual(2);
  const files = [...doc.sketch.keys()];
  expect(files.every(isSketchName)).toBe(true);
  expect(files).toEqual([...files].sort());
  expect(new Set(files.map((name) => name.toLowerCase())).size).toBe(files.length);
  expect(files.length === 0 || files.includes('sketch.ino')).toBe(true);
}

describe('whatever the user does', () => {
  it('the circuit stays sound, and undoing everything then redoing it gives the same circuits', async () => {
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        const doc = makeDoc();
        for (const s of steps) {
          attempt(doc, s);
          sound(doc);
        }
        const [end, code] = [plain(doc), [...doc.sketch]];
        let undone = 0;
        while (doc.undo()) undone++;
        expect(plain(doc)).toEqual({ parts: [], wires: [], junctions: [], probes: [], bench: [] });
        expect(doc.sketch.size).toBe(0);
        for (let i = 0; i < undone; i++) doc.redo();
        expect(plain(doc)).toEqual(end);
        expect([...doc.sketch]).toEqual(code);
      }),
      { numRuns: 300 },
    );
  });
});
