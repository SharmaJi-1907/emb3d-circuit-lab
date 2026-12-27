import { chmod, cp, link, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defOf } from '@anu/parts';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dropAutosave, holdsProject, readAutosave, readProject, saveProject, stampOf, writeAutosave } from '../src/disk.ts';
import { BadProject, Doc, filesOf, FORMAT_VERSION, MAX_SKETCH_BYTES, MAX_SKETCH_FILE_BYTES, MAX_SKETCH_FILES, openFiles } from '../src/index.ts';
import { addPart, addWire, makeDoc, pin, plain } from './helpers.ts';

function example(): Doc {
  const doc = makeDoc();
  const [v, r, led] = [addPart(doc, 'battery', 0, 0), addPart(doc, 'resistor', 6, -4), addPart(doc, 'led', 14, -4)];
  addWire(doc, pin(v, 'plus'), pin(r, '1'), [{ x: 0, y: -4 }]);
  addWire(doc, pin(r, '2'), pin(led, 'a'));
  addWire(doc, pin(led, 'k'), { at: { x: 20, y: 0 } });
  doc.run('Probe', { do: 'set-probe', channel: 1, at: pin(led, 'a') });
  doc.run('Set', { do: 'set-prop', part: r, key: 'ohms', value: 470 });
  return doc;
}

const BLINK = 'void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {}\n';
/** The example with code: a main file, a header, and a file with Windows line ends, a tab and no last line end. */
function coded(): Doc {
  const doc = example();
  doc.run('Code', [
    { do: 'add-file', name: 'sketch.ino', text: BLINK },
    { do: 'add-file', name: 'pins.h', text: '#define LED 13\n' },
    { do: 'add-file', name: 'Motor.cpp', text: '\uFEFF// motor\r\n\tint speed = 0;' },
  ]);
  return doc;
}

const SAMPLE = join(import.meta.dirname, 'samples', '0.1.0-no-code');

const edit = (files: Record<string, string>, name: string, change: (json: any) => void): Record<string, string> => {
  const json = JSON.parse(files[name]!);
  change(json);
  return { ...files, [name]: JSON.stringify(json) };
};

describe('project files', () => {
  it('give back the same project, and the same text again', () => {
    const doc = example();
    const files = filesOf(doc.project);
    const opened = openFiles(files, defOf);
    expect(opened.problems).toEqual([]);
    expect(opened.readOnly).toBe(false);
    expect(plain(new Doc(opened.project, defOf))).toEqual(plain(doc));
    expect(filesOf(opened.project, opened.unknown)).toEqual(files);
  });

  it('change one line when one part changes', () => {
    const doc = example();
    const before = filesOf(doc.project)['circuit.json']!.split('\n');
    doc.run('Set', { do: 'set-prop', part: [...doc.circuit.parts.keys()][1]!, key: 'ohms', value: 1000 });
    const after = filesOf(doc.project)['circuit.json']!.split('\n');
    expect(after.filter((line, i) => line !== before[i])).toHaveLength(1);
  });

  it('keep what a newer Anu wrote', () => {
    const doc = example();
    let files = filesOf(doc.project);
    files = edit(files, 'anu.json', (j) => Object.assign(j, { theme: 'x', formatVersion: 7 }));
    files = edit(files, 'circuit.json', (j) => {
      j.layers = [{ id: 'top' }];
      j.parts[0].weight = 12;
      j.parts[0].props.future = 'yes';
      j.wires[0].thickness = 2;
    });
    const { project, unknown, readOnly, problems } = openFiles(files, defOf);
    expect([readOnly, problems]).toEqual([false, []]);
    const again = filesOf(project, unknown);
    expect(JSON.parse(again['anu.json']!)).toEqual(JSON.parse(files['anu.json']!));
    expect(JSON.parse(again['circuit.json']!)).toEqual(JSON.parse(files['circuit.json']!));
  });

  it('open read-only when they are too new, and keep a part they do not know', () => {
    const files = edit(filesOf(example().project), 'circuit.json', (j) => {
      j.minReaderVersion = FORMAT_VERSION + 1;
      j.parts[0].type = 'flux-capacitor';
    });
    const { project, readOnly, problems } = openFiles(files, defOf);
    expect(readOnly).toBe(true);
    expect(problems.join()).toContain('flux-capacitor');
    expect(project.circuit.parts.size).toBe(3);
    expect(project.circuit.wires.size).toBe(3);
  });

  it('are written as version 2 only when an older Anu would lose some of the code', () => {
    const versions = (sketch: Record<string, string>): unknown[] => {
      const files = filesOf({ ...example().project, sketch: new Map(Object.entries(sketch)) });
      expect(openFiles(files, defOf)).toMatchObject({ readOnly: false, problems: [], project: { sketch: new Map(Object.entries(sketch)) } });
      return ['anu.json', 'circuit.json'].flatMap((name) => {
        const { formatVersion, minReaderVersion } = JSON.parse(files[name]!) as Record<string, unknown>;
        return [formatVersion, minReaderVersion];
      });
    };
    expect(versions({})).toEqual([1, 1, 1, 1]);
    expect(versions({ 'helper.cpp': '', 'sketch.ino': '' })).toEqual([1, 1, 1, 1]);
    for (const main of ['main.c', 'main.S', 'main.py', 'main.rs']) expect(versions({ [main]: 'x' }), main).toEqual([2, 2, 2, 2]);
    expect(versions({ 'fast.S': '', 'sketch.ino': '' })).toEqual([2, 2, 2, 2]);
  });

  it('leave out what is broken and say so', () => {
    const files = edit(filesOf(example().project), 'circuit.json', (j) => {
      j.parts[1].props.ohms = -4;
      j.parts.push({ id: 'zz' }, null, { ...j.parts[0] });
      j.wires.push({ id: 'w9', a: { part: 'nobody', pin: '1' }, b: { junction: 'none' } });
    });
    const { project, problems } = openFiles(files, defOf);
    expect(problems).toHaveLength(5);
    expect(project.circuit.parts.size).toBe(3);
    expect(project.circuit.wires.size).toBe(3);
  });

  it.each([
    ['no files', {}],
    ['only one file', { 'anu.json': filesOf(makeDoc().project)['anu.json']! }],
    ['not JSON', { ...filesOf(makeDoc().project), 'circuit.json': '{"parts": [' }],
    ['another program', { ...filesOf(makeDoc().project), 'anu.json': '{"formatVersion":1,"minReaderVersion":1}' }],
  ])('say what is wrong: %s', (_name, files) => {
    expect(() => openFiles(files, defOf)).toThrow(BadProject);
  });

  it('survive hostile files', () => {
    const files = filesOf(example().project);
    const put = (items: object): Record<string, string> => edit(files, 'circuit.json', (c) => Object.assign(c, items));
    // A label that cannot be turned into text.
    expect(openFiles(put({ parts: [{ id: 'p1', type: 'resistor', x: 'no', y: 0, label: { toString: 1, valueOf: 1 } }] }), defOf).problems.join()).toContain('Part p1 is damaged');
    // Something nested so deeply that it could never be written again.
    const deep = `${'['.repeat(20_000)}${']'.repeat(20_000)}`;
    expect(() => openFiles({ ...files, 'circuit.json': files['circuit.json']!.replace('{', `{"deep":${deep},`) }, defOf)).toThrow(BadProject);
    // An end that says it is on a junction and on a pin.
    const both = openFiles(put({ wires: [{ id: 'w1', a: { junction: 'j1', part: 'r', pin: '9' }, b: { junction: 'j2' }, bends: [] }], junctions: [{ id: 'j1', x: 0, y: 0 }, { id: 'j2', x: 1, y: 0 }], probes: [] }), defOf);
    expect(both.project.circuit.wires.get('w1')?.a).toEqual({ junction: 'j1' });
  });

  it('keep where the user put parts on the breadboard, one on each line, and write nothing when there are none', () => {
    const doc = example();
    expect(filesOf(doc.project)['circuit.json']).not.toContain('bench');
    const [v, r] = [...doc.circuit.parts.keys()] as [string, string];
    doc.run('Move', [
      { do: 'place-on-bench', part: r, place: { board: 1, col: 30, row: 'c', turn: 2 } },
      { do: 'place-on-bench', part: v, place: { x: -120.5, y: 30, turn: 1 } },
    ]);
    const files = filesOf(doc.project);
    expect(files['circuit.json']).toContain(`    {"part":"${r}","board":1,"col":30,"row":"c","turn":2}`);
    const opened = openFiles(files, defOf);
    expect(opened.problems).toEqual([]);
    expect(plain(new Doc(opened.project, defOf))).toEqual(plain(doc));
    expect(filesOf(opened.project, opened.unknown)).toEqual(files);
  });

  it('keep the order in which the parts were added, which the breadboard goes by, and drop a number that cannot be one', () => {
    const doc = example();
    const made = (d: Doc): (number | undefined)[] => [...d.circuit.parts.values()].sort((p, q) => (p.label < q.label ? -1 : 1)).map((p) => p.made);
    expect(made(doc)).toEqual([3, 2, 1]);
    const files = filesOf(doc.project);
    expect(made(new Doc(openFiles(files, defOf).project, defOf))).toEqual([3, 2, 1]);
    const odd = openFiles(edit(files, 'circuit.json', (j) => ((j.parts[0].made = 'first'), (j.parts[1].made = -2), (j.parts[2].made = 1.5))), defOf);
    expect([made(new Doc(odd.project, defOf)), odd.problems]).toEqual([[undefined, undefined, undefined], []]);
    // A part added later, pasted or put back by undo comes after all that are there.
    const added = addPart(doc, 'resistor', 30, 0);
    doc.run('Paste', { do: 'paste', clip: { parts: [doc.circuit.parts.get(added)!], wires: [], junctions: [] }, by: { x: 2, y: 2 } });
    expect([...doc.circuit.parts.values()].map((p) => p.made)).toEqual([1, 2, 3, 4, 5]);
  });

  it('leave out a place on the breadboard that cannot be right and say so, and keep what a newer Anu added to one', () => {
    const [v, r, led] = [...example().circuit.parts.keys()] as [string, string, string];
    const good = { part: r, board: 0, col: 5, row: 'e', turn: 0, height: 3 };
    const files = edit(filesOf(example().project), 'circuit.json', (j) => {
      j.bench = [
        good,
        { part: v, board: 0, col: 99, row: 'e', turn: 0 },
        { part: led, x: 'far', y: 0, turn: 0 },
        { part: r, board: 0, col: 9, row: 'a', turn: 0 },
        { part: led, board: 0, col: 9, row: 'ab', turn: 0 },
        { part: led, board: -1, col: 9, row: 'a', turn: 0 },
        { part: led, board: 0, col: 9, row: 'a' },
        { part: led, board: 0, col: 9, row: 'a', turn: 1, x: 4, y: 4 },
        null,
        7,
        { board: 0, col: 9, row: 'a', turn: 0 },
        // Its part was deleted by an Anu from before there was a breadboard: nothing to tell the user.
        { part: 'gone', board: 0, col: 9, row: 'a', turn: 0 },
      ];
    });
    const { project, unknown, problems } = openFiles(files, defOf);
    expect(problems).toHaveLength(9);
    expect(problems[0]).toMatch(/^The place of V1 on the breadboard is damaged/);
    expect([...project.circuit.bench]).toEqual([[r, { board: 0, col: 5, row: 'e', turn: 0, height: 3 }], [led, { board: 0, col: 9, row: 'a', turn: 1 }]]);
    expect(JSON.parse(filesOf(project, unknown)['circuit.json']!).bench).toEqual([{ part: led, board: 0, col: 9, row: 'a', turn: 1 }, good].sort((p, q) => (p.part < q.part ? -1 : 1)));
    for (const bench of [7, 'x', { a: 1 }, null]) {
      const opened = openFiles(edit(files, 'circuit.json', (j) => (j.bench = bench)), defOf);
      expect([opened.project.circuit.bench.size, opened.problems.length]).toEqual([0, 1]);
    }
  });

  it('open quickly when thousands of parts have no name', () => {
    const files = edit(filesOf(example().project), 'circuit.json', (c) => Object.assign(c, { wires: [], probes: [], junctions: [], parts: Array.from({ length: 20_000 }, (_, i) => ({ id: `p${i}`, type: 'resistor', x: i % 1000, y: 0 })) }));
    const start = process.cpuUsage();
    const labels = [...openFiles(files, defOf).project.circuit.parts.values()].map((p) => p.label);
    expect(new Set(labels).size).toBe(20_000);
    expect(process.cpuUsage(start).user / 1e6).toBeLessThan(5);
  }, 60_000);

  it('never crash on strange content', async () => {
    await fc.assert(
      fc.property(fc.dictionary(fc.constantFrom('parts', 'wires', 'junctions', 'probes', 'bench', 'x', '__proto__'), fc.jsonValue()), (body) => {
        const files = { ...filesOf(makeDoc().project), 'circuit.json': JSON.stringify({ ...body, formatVersion: 1, minReaderVersion: 1 }) };
        const { project, unknown } = openFiles(files, defOf);
        openFiles(filesOf(project, unknown), defOf);
      }),
      { numRuns: 500 },
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('code in project files', () => {
  it('goes into the sketch folder as it is, and comes back the same', () => {
    const doc = coded();
    const files = filesOf(doc.project);
    expect(Object.keys(files)).toEqual(['anu.json', 'circuit.json', 'sketch/Motor.cpp', 'sketch/pins.h', 'sketch/sketch.ino']);
    expect(files['sketch/sketch.ino']).toBe(BLINK);
    const opened = openFiles(files, defOf);
    expect(opened.problems).toEqual([]);
    expect([...opened.project.sketch]).toEqual([...doc.sketch]);
    expect(filesOf(opened.project, opened.unknown)).toEqual(files);
    // The code is not in the JSON files, so a version without code reads them as before.
    expect(filesOf(example().project)).toEqual({ 'anu.json': files['anu.json'], 'circuit.json': files['circuit.json'] });
  });

  it.each([
    ['a name that leads out of the folder', { 'sketch/../evil.ino': '' }, 'not a code file'],
    ['a folder inside', { 'sketch/lib/x.h': '' }, 'not a code file'],
    ['another kind of file', { 'sketch/notes.txt': '' }, 'not a code file'],
    ['no name', { 'sketch/': '' }, 'not a code file'],
    ['something that is not text', { 'sketch/sketch.ino': 5 as unknown as string }, 'not a code file'],
    ['a file that is too big', { 'sketch/sketch.ino': 'x'.repeat(MAX_SKETCH_FILE_BYTES + 1) }, 'sketch.ino is too big'],
    ['too much code', Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`sketch/f${i}.h`, 'x'.repeat(MAX_SKETCH_FILE_BYTES)])), 'together'],
    ['too many files', Object.fromEntries(Array.from({ length: MAX_SKETCH_FILES + 1 }, (_, i) => [`sketch/f${i}.h`, ''])), 'code files at most'],
  ])('do not open with %s, rather than lose it at the next save', (_name, code, words) => {
    const files = { ...filesOf(example().project), ...code };
    expect(() => openFiles(files, defOf)).toThrow(BadProject);
    expect(() => openFiles(files, defOf)).toThrow(words);
  });

  it('open without sketch.ino and say so, and keep two names that differ only in capitals', () => {
    const files = { ...filesOf(example().project), 'sketch/Pins.h': 'a', 'sketch/pins.h': 'b', 'Sketch/x.ino': 'not ours', 'notes.txt': 'not ours' };
    const { project, unknown, problems } = openFiles(files, defOf);
    expect(problems).toEqual(['The code has no main file, such as sketch.ino. Add one before you build.']);
    expect([...project.sketch]).toEqual([['Pins.h', 'a'], ['pins.h', 'b']]);
    expect(Object.keys(filesOf(project, unknown))).toEqual(['anu.json', 'circuit.json', 'sketch/Pins.h', 'sketch/pins.h']);
    // The main file can still be added, and then the rest works.
    const doc = new Doc(project, defOf);
    doc.run('New file', { do: 'add-file', name: 'sketch.ino' });
    expect(doc.sketch.size).toBe(3);
  });
});

describe('a project saved by version 0.1.0, before there was code', () => {
  const sample = async (): Promise<Record<string, string>> => ({
    'anu.json': await readFile(join(SAMPLE, 'anu.json'), 'utf8'),
    'circuit.json': await readFile(join(SAMPLE, 'circuit.json'), 'utf8'),
  });

  it('opens without problems and without code, and gives the same text again', async () => {
    const files = await sample();
    const opened = openFiles(files, defOf);
    expect([opened.problems, opened.readOnly, opened.project.sketch.size]).toEqual([[], false, 0]);
    // Version 0.1.0 did not write the order in which the parts were added, and gets none put in.
    const unnumbered = JSON.parse(JSON.stringify(plain(example()), (key, value: unknown) => (key === 'made' ? undefined : value)));
    expect(plain(new Doc(opened.project, defOf))).toEqual(unnumbered);
    expect(filesOf(opened.project, opened.unknown)).toEqual(files);
  });

  it('is not changed on disk by opening and saving it', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'anu-sample-'));
    try {
      await cp(SAMPLE, folder, { recursive: true });
      const { files, stamp } = await readProject(folder);
      expect(files).toEqual(await sample());
      const opened = openFiles(files, defOf);
      await saveProject(folder, filesOf(opened.project, opened.unknown), stamp);
      expect((await readdir(folder)).sort()).toEqual(['anu.json', 'circuit.json']);
      for (const name of ['anu.json', 'circuit.json']) expect(await readFile(join(folder, name))).toEqual(await readFile(join(SAMPLE, name)));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});

describe('the disk', () => {
  let folder: string;
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'anu-'))));
  afterEach(() => rm(folder, { recursive: true, force: true }));
  const inSketch = (...names: string[]): string => join(folder, 'sketch', ...names);
  const listed = async (...names: string[]): Promise<string[]> => (await readdir(join(folder, ...names))).sort();

  it('saves the code as ordinary files, reads it back and leaves nothing else behind', async () => {
    const files = filesOf(coded().project);
    const stamp = await saveProject(folder, files);
    expect(await readProject(folder)).toEqual({ files, stamp });
    expect(await readFile(inSketch('sketch.ino'), 'utf8')).toBe(BLINK);
    await saveProject(folder, files, stamp);
    expect(await listed()).toEqual(['anu.json', 'circuit.json', 'sketch']);
    expect(await listed('sketch')).toEqual(['Motor.cpp', 'pins.h', 'sketch.ino']);
  });

  it.each([
    ['changed', () => writeFile(inSketch('pins.h'), '#define LED 12\n')],
    ['added', () => writeFile(inSketch('extra.h'), '')],
    ['removed', () => rm(inSketch('pins.h'))],
    ['removed all of', () => rm(inSketch(), { recursive: true })],
  ])('does not write over code that another program %s', async (_what, outside) => {
    const doc = coded();
    const stamp = await saveProject(folder, filesOf(doc.project));
    await outside();
    const theirs = (await readProject(folder)).files;
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: 'mine' });
    addPart(doc, 'led', 30, 0);
    await expect(saveProject(folder, filesOf(doc.project), stamp)).rejects.toMatchObject({ reason: 'changed-on-disk' });
    expect((await readProject(folder)).files).toEqual(theirs);
    // The user chose to overwrite.
    await saveProject(folder, filesOf(doc.project));
    expect((await readProject(folder)).files).toEqual(filesOf(doc.project));
  });

  it('removes a code file that was deleted or renamed in Anu, and nothing else', async () => {
    const doc = coded();
    doc.run('New file', { do: 'add-file', name: 'blink.h', text: 'kept' });
    let stamp = await saveProject(folder, filesOf(doc.project));
    // Not ours: other kinds of file, folders, and names we would never give.
    await mkdir(inSketch('data'));
    for (const name of ['notes.txt', 'data/values.csv', 'data/inside.h', 'odd name.ino', '.hidden.h', 'UPPER.INO']) await writeFile(inSketch(name), 'theirs');
    const others = ['.hidden.h', 'UPPER.INO', 'data', 'notes.txt', 'odd name.ino'];
    doc.run('Tidy', [{ do: 'delete-file', name: 'pins.h' }, { do: 'rename-file', name: 'Motor.cpp', to: 'drive.cpp' }, { do: 'rename-file', name: 'blink.h', to: 'Blink.h' }]);
    stamp = await saveProject(folder, filesOf(doc.project), stamp);
    expect(await listed('sketch')).toEqual([...others, 'Blink.h', 'drive.cpp', 'sketch.ino'].sort());
    expect(await readFile(inSketch('Blink.h'), 'utf8')).toBe('kept');
    expect(await readProject(folder)).toEqual({ files: filesOf(doc.project), stamp });
    // The last code goes, and what is not ours still stays.
    doc.run('Tidy', [{ do: 'delete-file', name: 'Blink.h' }, { do: 'delete-file', name: 'drive.cpp' }, { do: 'delete-file', name: 'sketch.ino' }]);
    await saveProject(folder, filesOf(doc.project), stamp);
    expect(await listed('sketch')).toEqual(others);
    expect(await listed('sketch', 'data')).toEqual(['inside.h', 'values.csv']);
    for (const name of others.filter((other) => other !== 'data')) expect(await readFile(inSketch(name), 'utf8')).toBe('theirs');
  });

  it('removes the code folder with the last code file, and makes none without code', async () => {
    const doc = coded();
    const stamp = await saveProject(folder, filesOf(doc.project));
    doc.run('Tidy', [{ do: 'delete-file', name: 'pins.h' }, { do: 'delete-file', name: 'Motor.cpp' }, { do: 'delete-file', name: 'sketch.ino' }]);
    await saveProject(folder, filesOf(doc.project), stamp);
    expect(await listed()).toEqual(['anu.json', 'circuit.json']);
    await saveProject(folder, filesOf(example().project));
    expect(await listed()).toEqual(['anu.json', 'circuit.json']);
  });

  it('does not follow a link in place of the code folder', async () => {
    const [project, elsewhere] = [join(folder, 'project'), join(folder, 'elsewhere')];
    await mkdir(project);
    await mkdir(elsewhere);
    await writeFile(join(elsewhere, 'sketch.ino'), 'secret');
    await symlink(elsewhere, join(project, 'sketch'));
    await expect(readProject(project)).rejects.toThrow(/^sketch in this project is not an ordinary folder\.$/);
    for (const files of [filesOf(coded().project), filesOf(example().project)]) await expect(saveProject(project, files)).rejects.toThrow('not an ordinary folder');
    expect(await readdir(project)).toEqual(['sketch']);
    expect(await readdir(elsewhere)).toEqual(['sketch.ino']);
    expect(await readFile(join(elsewhere, 'sketch.ino'), 'utf8')).toBe('secret');
    // A file in its place is no folder either.
    await rm(join(project, 'sketch'));
    await writeFile(join(project, 'sketch'), 'a file');
    await expect(readProject(project)).rejects.toThrow('not an ordinary folder');
    await expect(saveProject(project, filesOf(coded().project))).rejects.toThrow('not an ordinary folder');
    expect(await readFile(join(project, 'sketch'), 'utf8')).toBe('a file');
  });

  it('does not follow a link in place of a code file', async () => {
    const secret = join(folder, 'secret.txt');
    await writeFile(secret, 'secret');
    await mkdir(inSketch());
    await symlink(secret, inSketch('sketch.ino'));
    await expect(readProject(folder)).rejects.toThrow(/^sketch\/sketch\.ino is not an ordinary file, so Anu leaves it alone\.$/);
    // Neither to write over it, with or without a look at what is there first.
    const files = filesOf(coded().project);
    await expect(saveProject(folder, files)).rejects.toThrow('not an ordinary file');
    await expect(saveProject(folder, files, 'a stamp')).rejects.toThrow('not an ordinary file');
    expect(await listed()).toEqual(['secret.txt', 'sketch']);
    expect(await listed('sketch')).toEqual(['sketch.ino']);
    expect(await readFile(secret, 'utf8')).toBe('secret');
    // A folder with a code file's name is refused in the same way.
    await rm(inSketch('sketch.ino'));
    await mkdir(inSketch('sketch.ino'));
    await expect(readProject(folder)).rejects.toThrow('not an ordinary file');
    await expect(saveProject(folder, files)).rejects.toThrow('not an ordinary file');
    expect(await listed('sketch')).toEqual(['sketch.ino']);
  });

  it('leaves alone a link that is not in the project when it removes old code', async () => {
    const secret = join(folder, 'secret.txt');
    await writeFile(secret, 'secret');
    await mkdir(inSketch());
    await writeFile(inSketch('old.h'), 'old');
    await symlink(secret, inSketch('link.h'));
    await saveProject(folder, filesOf(coded().project));
    expect(await listed('sketch')).toEqual(['Motor.cpp', 'link.h', 'pins.h', 'sketch.ino']);
    expect(await readFile(secret, 'utf8')).toBe('secret');
  });

  it('removes both names of a file that has two, and not the one that is kept', async () => {
    const doc = coded();
    doc.run('New file', { do: 'add-file', name: 'blink.h', text: 'kept' });
    const stamp = await saveProject(folder, filesOf(doc.project));
    doc.run('Rename', { do: 'rename-file', name: 'blink.h', to: 'Blink.h' });
    // Another program has made the new name already, as a second name for the same file.
    await link(inSketch('blink.h'), inSketch('Blink.h'));
    await expect(saveProject(folder, filesOf(doc.project), stamp)).rejects.toMatchObject({ reason: 'changed-on-disk' });
    await saveProject(folder, filesOf(doc.project));
    expect(await listed('sketch')).toEqual(['Blink.h', 'Motor.cpp', 'pins.h', 'sketch.ino']);
    expect(await readFile(inSketch('Blink.h'), 'utf8')).toBe('kept');
  });

  it('refuses code that is too big or too much, before reading or writing it', async () => {
    const doc = coded();
    const stamp = await saveProject(folder, filesOf(doc.project));
    const files = filesOf(doc.project);
    await expect(saveProject(folder, { ...files, 'sketch/big.h': 'x'.repeat(MAX_SKETCH_FILE_BYTES + 1) }, stamp)).rejects.toThrow(/^sketch\/big\.h is too big/);
    await expect(saveProject(folder, { ...files, ...Object.fromEntries(Array.from({ length: MAX_SKETCH_FILES }, (_, i) => [`sketch/f${i}.h`, ''])) }, stamp)).rejects.toThrow('code files at most');
    expect(await readProject(folder)).toEqual({ files, stamp });
    await writeFile(inSketch('big.h'), Buffer.alloc(MAX_SKETCH_FILE_BYTES + 1, 'x'));
    await expect(readProject(folder)).rejects.toThrow(/^sketch\/big\.h is too big\. A code file can be 1 MB at most\.$/);
    // Small enough as bytes, but not as the text the window would get.
    await writeFile(inSketch('big.h'), Buffer.alloc(MAX_SKETCH_FILE_BYTES / 2, 0xff));
    await expect(readProject(folder)).rejects.toThrow(/^sketch\/big\.h is too big/);
    await rm(inSketch('big.h'));
    for (let i = 0; i < MAX_SKETCH_BYTES / MAX_SKETCH_FILE_BYTES; i++) await writeFile(inSketch(`f${i}.h`), Buffer.alloc(MAX_SKETCH_FILE_BYTES, 'x'));
    await expect(readProject(folder)).rejects.toThrow('All the code files together');
    for (let i = 0; i < MAX_SKETCH_FILES; i++) await writeFile(inSketch(`f${i}.h`), '');
    await expect(readProject(folder)).rejects.toThrow(`A project can have ${MAX_SKETCH_FILES} code files at most`);
    // Also when the user says to write over whatever is there: these files are not ours to remove.
    await expect(saveProject(folder, files)).rejects.toThrow('code files at most');
    expect(await listed('sketch')).toHaveLength(MAX_SKETCH_FILES + 3);
  });

  it.each(['sketch/../evil.ino', 'sketch/a/b.ino', 'sketch/x.txt', 'Sketch/x.ino', 'sketch/.hidden.h', 'sketch/con.h', 'sketch/', '/tmp/x.ino', 'x.ino'])(
    'does not write %s',
    async (name) => {
      await expect(saveProject(folder, { ...filesOf(example().project), [name]: 'x' })).rejects.toThrow('does not write');
      expect(await readdir(folder)).toEqual([]);
    },
  );

  it('does not write code that is not text', async () => {
    await expect(saveProject(folder, { ...filesOf(example().project), 'sketch/sketch.ino': 5 as unknown as string })).rejects.toThrow('does not write');
    expect(await readdir(folder)).toEqual([]);
  });

  it('leaves a code file that was not UTF-8 as it was, until it is edited', async () => {
    const stamp = await saveProject(folder, filesOf(coded().project));
    const latin1 = Buffer.from([0x2f, 0x2f, 0x20, 0xe9, 0x0d, 0x0a]); // "// é" in an old encoding
    await writeFile(inSketch('pins.h'), latin1);
    await expect(saveProject(folder, filesOf(coded().project), stamp)).rejects.toMatchObject({ reason: 'changed-on-disk' });
    const read = await readProject(folder);
    expect(read.files['sketch/pins.h']).toBe('// \uFFFD\r\n');
    const opened = openFiles(read.files, defOf);
    const doc = new Doc(opened.project, defOf);
    const before = await stat(inSketch('pins.h'));
    doc.run('Type', { do: 'set-file', name: 'sketch.ino', text: 'edited' });
    const next = await saveProject(folder, filesOf(doc.project, opened.unknown), read.stamp);
    expect(await readFile(inSketch('pins.h'))).toEqual(latin1);
    // Not written at all, and the file that was edited is.
    expect((await stat(inSketch('pins.h'))).ino).toBe(before.ino);
    expect(await readFile(inSketch('sketch.ino'), 'utf8')).toBe('edited');
    expect((await readProject(folder)).stamp).toBe(next);
    doc.run('Type', { do: 'set-file', name: 'pins.h', text: '// é\n' });
    await saveProject(folder, filesOf(doc.project, opened.unknown), next);
    expect(await readFile(inSketch('pins.h'))).toEqual(Buffer.from('// é\n', 'utf8'));
  });

  it('knows its own save again when the code held half a character', async () => {
    const doc = coded();
    doc.run('Type', { do: 'set-file', name: 'pins.h', text: 'a\uD83Db' });
    const stamp = await saveProject(folder, filesOf(doc.project));
    const read = await readProject(folder);
    expect(read.files['sketch/pins.h']).toBe('a\uFFFDb');
    expect(read.stamp).toBe(stamp);
    await saveProject(folder, filesOf(doc.project), stamp);
  });

  it('keeps a private code file private', async () => {
    const doc = coded();
    const stamp = await saveProject(folder, filesOf(doc.project));
    await chmod(inSketch('pins.h'), 0o600);
    doc.run('Type', { do: 'set-file', name: 'pins.h', text: 'changed' });
    await saveProject(folder, filesOf(doc.project), stamp);
    expect(await readFile(inSketch('pins.h'), 'utf8')).toBe('changed');
    expect((await stat(inSketch('pins.h'))).mode & 0o777).toBe(0o600);
  });

  it('changes no code when one of the files cannot be written', async () => {
    const doc = coded();
    const files = filesOf(doc.project);
    const stamp = await saveProject(folder, files);
    doc.run('Type', [{ do: 'set-file', name: 'pins.h', text: 'newer' }, { do: 'delete-file', name: 'Motor.cpp' }, { do: 'add-file', name: 'new.h' }]);
    const broken = { ...filesOf(doc.project), 'anu.json': Symbol('cannot be written') as unknown as string };
    await expect(saveProject(folder, broken, stamp)).rejects.toThrow();
    expect(await readProject(folder)).toEqual({ files, stamp });
    expect(await listed('sketch')).toEqual(['Motor.cpp', 'pins.h', 'sketch.ino']);
    // Nor is a folder for the code left behind when there was none.
    const empty = join(folder, 'new');
    await mkdir(empty);
    await expect(saveProject(empty, broken)).rejects.toThrow();
    expect(await readdir(empty)).toEqual([]);
  });

  it('counts a folder for code as a project that saving would replace', async () => {
    expect(await holdsProject(folder)).toBe(false);
    await mkdir(inSketch());
    expect(await holdsProject(folder)).toBe(true);
    await rm(inSketch(), { recursive: true });
    await symlink(tmpdir(), inSketch());
    expect(await holdsProject(folder)).toBe(true);
  });

  it('keeps unsaved code apart from the project too', async () => {
    const files = filesOf(coded().project);
    await saveProject(folder, files);
    const newer = { ...files, 'sketch/sketch.ino': 'newer', 'sketch/added.h': '' };
    await writeAutosave(folder, newer);
    expect((await readProject(folder)).files).toEqual(files);
    expect(await readAutosave(folder)).toEqual(newer);
    expect(stampOf(newer)).not.toBe(stampOf(files));
    // What could not be a file of ours is not taken from a copy that somebody changed.
    await writeFile(join(folder, '.anu', 'autosave.json'), JSON.stringify({ ...newer, 'sketch/../evil.ino': 'x', 'sketch/a/b.h': 'x', 'notes.txt': 'x', 'sketch/n.h': 5 }));
    expect(await readAutosave(folder)).toEqual(newer);
  });

  it('saves, reads back and leaves nothing else behind', async () => {
    const files = filesOf(example().project);
    const stamp = await saveProject(folder, files);
    expect(await readProject(folder)).toEqual({ files, stamp });
    await saveProject(folder, files, stamp);
    expect((await readdir(folder)).sort()).toEqual(['anu.json', 'circuit.json']);
  });

  it('does not write over a change made by another program', async () => {
    const files = filesOf(example().project);
    const stamp = await saveProject(folder, files);
    await writeFile(join(folder, 'circuit.json'), 'edited elsewhere');
    await expect(saveProject(folder, files, stamp)).rejects.toMatchObject({ reason: 'changed-on-disk' });
    expect(await readFile(join(folder, 'circuit.json'), 'utf8')).toBe('edited elsewhere');
    await saveProject(folder, files); // the user chose to overwrite
    expect((await readProject(folder)).files).toEqual(files);
  });

  it('changes nothing when one of the files cannot be written', async () => {
    const files = filesOf(example().project);
    const stamp = await saveProject(folder, files);
    const broken = { ...files, 'circuit.json': 'newer', 'anu.json': Symbol('cannot be written') as unknown as string };
    await expect(saveProject(folder, broken, stamp)).rejects.toThrow();
    expect(await readProject(folder)).toEqual({ files, stamp });
    expect((await readdir(folder)).sort()).toEqual(['anu.json', 'circuit.json']);
  });

  it('keeps a private file private', async () => {
    const files = filesOf(example().project);
    await saveProject(folder, files);
    await chmod(join(folder, 'circuit.json'), 0o600);
    await saveProject(folder, files);
    expect((await stat(join(folder, 'circuit.json'))).mode & 0o777).toBe(0o600);
  });

  it('does not follow a link out of the project', async () => {
    await mkdir(join(folder, 'project'));
    await mkdir(join(folder, 'elsewhere'));
    await symlink(join(folder, 'elsewhere'), join(folder, 'project', '.anu'));
    await expect(writeAutosave(join(folder, 'project'), { 'anu.json': 'x' })).rejects.toThrow('not an ordinary folder');
    expect(await readdir(join(folder, 'elsewhere'))).toEqual([]);
  });

  it.each(['circuit.json', 'anu.json'])('does not follow a link in place of %s', async (name) => {
    const [project, secret] = [join(folder, 'project'), join(folder, 'secret.txt')];
    await saveProject(project, filesOf(example().project));
    await writeFile(secret, 'secret');
    await rm(join(project, name));
    await symlink(secret, join(project, name));
    await expect(readProject(project)).rejects.toThrow(`${name} is not a file Anu can open`);
    expect(await readFile(secret, 'utf8')).toBe('secret');
  });

  it('does not follow a link in place of the unsaved work', async () => {
    const secret = join(folder, 'secret.json');
    await writeFile(secret, '{"anu.json":"secret"}');
    await writeAutosave(folder, { 'anu.json': 'x' });
    await dropAutosave(folder);
    await symlink(secret, join(folder, '.anu', 'autosave.json'));
    await expect(readAutosave(folder)).rejects.toThrow('not a file Anu can open');
  });

  it('does not bring back a project folder that was moved away', async () => {
    const gone = join(folder, 'gone');
    await expect(writeAutosave(gone, { 'anu.json': 'x' })).rejects.toThrow();
    await expect(saveProject(gone, { 'anu.json': 'x' }, 'the last stamp')).rejects.toMatchObject({ reason: 'changed-on-disk' });
    expect(await readdir(folder)).toEqual([]);
  });

  it('writes only its own files', async () => {
    await expect(saveProject(folder, { '../evil': 'x' })).rejects.toThrow('does not write');
    expect(await readdir(folder)).toEqual([]);
  });

  it('keeps unsaved work apart from the project', async () => {
    const files = filesOf(example().project);
    await saveProject(folder, files);
    const newer = { ...files, 'anu.json': 'newer' };
    await writeAutosave(folder, newer);
    expect((await readProject(folder)).files).toEqual(files);
    expect(await readAutosave(folder)).toEqual(newer);
    await dropAutosave(folder);
    await dropAutosave(folder);
    expect(await readAutosave(folder)).toBeUndefined();
    await writeFile(join(folder, '.anu', 'autosave.json'), '{"half');
    expect(await readAutosave(folder)).toBeUndefined();
  });
});
