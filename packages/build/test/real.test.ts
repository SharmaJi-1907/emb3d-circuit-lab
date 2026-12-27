// The same things with the real arduino-cli and the real Arduino AVR pack, when this computer has them.
// The pack is only read, through a link: nothing is installed, removed or changed in it, and nothing is uploaded.
import { existsSync } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BuildResult, CodeEvent } from '@anu/contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { debugInfoOf, findCli, foldersOf, Tools } from '../src/index.ts';
import { DEBUG_SAMPLE, DEBUG_SOURCE, debugSketch, sketchOf } from './helpers.ts';

/** A folder like `~/.arduino15` that holds the Arduino AVR pack. `ANU_TEST_ARDUINO_DATA` names another one. */
const SOURCE = process.env.ANU_TEST_ARDUINO_DATA ?? join(homedir(), '.arduino15');
const real = await findCli(foldersOf('/nowhere'));
const hasPack = existsSync(join(SOURCE, 'packages', 'arduino', 'hardware', 'avr'));
const why = real === undefined ? 'arduino-cli is not installed on this computer' : !hasPack ? `the Arduino AVR pack is not in ${SOURCE}` : '';
if (why) console.warn(`\n  SKIPPED: the tests with the real arduino-cli, because ${why}.\n`);

async function home(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'anu-real-'));
  await mkdir(join(folder, 'data'));
  await symlink(join(SOURCE, 'packages'), join(folder, 'data', 'packages'));
  for (const name of ['package_index.json', 'package_index.json.sig', 'library_index.json.sig']) {
    if (existsSync(join(SOURCE, name))) await symlink(join(SOURCE, name), join(folder, 'data', name));
  }
  // A copy, three days old: arduino-cli wants to fetch a list that is older than an hour, and there is no network here.
  if (existsSync(join(SOURCE, 'library_index.json'))) {
    const index = join(folder, 'data', 'library_index.json');
    await copyFile(join(SOURCE, 'library_index.json'), index);
    const old = new Date(Date.now() - 3 * 24 * 3600 * 1000);
    await utimes(index, old, old);
  }
  return folder;
}

const failed = (result: BuildResult): Extract<BuildResult, { ok: false }> => {
  if (result.ok) throw new Error('The build should have failed.');
  return result;
};

describe.skipIf(why !== '')('the real arduino-cli', () => {
  let folder: string;
  let tools: Tools;
  const events: CodeEvent[] = [];
  beforeAll(async () => {
    folder = await home();
    tools = new Tools({ home: folder, tell: (event) => events.push(event) });
  });
  afterAll(async () => {
    tools.close();
    await rm(folder, { recursive: true, force: true });
  });

  it('is found and says its version', async () => {
    expect((await tools.tools())?.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('builds blink for the Uno and gives the program', async () => {
    const result = await tools.build(sketchOf({ 'sketch.ino': 'void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}\n' }), 'arduino:avr:uno');
    if (!result.ok) throw new Error(`The build failed: ${result.text} ${JSON.stringify(result.issues)}`);
    expect(result.issues).toEqual([]);
    expect(result.hex).toMatch(/^:[0-9A-F]+\r?\n/);
    expect(result.hex!.trim().endsWith(':00000001FF')).toBe(true);
    expect(result.flash.of).toBe(32256);
    expect(result.memory.of).toBe(2048);
    expect(result.flash.used).toBeGreaterThan(500);
    expect(result.flash.used).toBeLessThan(2000);
    const built = tools.programFolder(result.program, 'arduino:avr:uno')!;
    expect(await readdir(built)).toContain('sketch.ino.hex');
    // The same program is not offered for another board.
    expect(tools.programFolder(result.program, 'arduino:avr:mega')).toBeUndefined();
  }, 60_000);

  it('gives errors with the lines of the files as the user wrote them', async () => {
    const sketch = sketchOf({
      // The functions are used before they are written, so arduino-cli adds lines of its own. The numbers must not shift.
      'sketch.ino': '#include "pins.h"\nvoid setup() {\n  pinMode(LED, OUTPUT)\n  Serial.begin(9600);\n  helper();\n}\nvoid loop() {\n  digitalwrite(LED, HIGH);\n  blink(3);\n}\nvoid blink(int times) {\n  delay(x);\n}\n',
      'extra.ino': '// a second file\n\nvoid helper() {\n  undefinedThing();\n}\n',
      'pins.h': '#define LED 13\n',
    });
    const result = failed(await tools.build(sketch, 'arduino:avr:uno'));
    expect(result.reason).toBe('errors');
    expect(result.issues.map((issue) => [issue.file, issue.line, issue.column, issue.text])).toEqual([
      ['sketch.ino', 4, 3, "expected ';' before 'Serial'"],
      ['sketch.ino', 8, 3, "'digitalwrite' was not declared in this scope"],
      ['sketch.ino', 12, 9, "'x' was not declared in this scope"],
      ['extra.ino', 4, 3, "'undefinedThing' was not declared in this scope"],
    ]);
    expect(result.issues.map((issue) => issue.hint)).toEqual([
      'A semicolon ; is missing at the end of line 3. Every statement ends with one.',
      'Capital letters count: write digitalWrite, not digitalwrite.',
      expect.stringContaining('The name x is not known here'),
      expect.stringContaining('There is no function called undefinedThing here'),
    ]);
    expect(JSON.stringify(result)).not.toContain(folder);
    expect(JSON.stringify(result)).not.toContain(homedir());
  }, 60_000);

  it.each([
    ['a header that is not there', '#include <Servoo.h>\nvoid setup() {}\nvoid loop() {}\n', ['sketch.ino', 1, 'Servoo.h: No such file or directory', 'install that library']],
    ['a missing brace', 'void setup() {\n  pinMode(13, OUTPUT);\nvoid loop() {\n}\n', ['sketch.ino', 3, "a function-definition is not allowed here before '{' token", 'closing brace } is missing above']],
    ['no setup', 'void loop() {\n}\n', [null, 0, "undefined reference to `setup'", 'void setup() { }']],
    ['curly quotes', 'void setup() { Serial.begin(9600); Serial.println(“hi”); }\nvoid loop() {}\n', ['sketch.ino', 1, "stray '\\342' in program", 'curly quote']],
    ['too much memory', 'char ram[3000];\nvoid setup() { for (int i = 0; i < 3000; i++) ram[i] = analogRead(0); Serial.begin(9600); Serial.print(ram[analogRead(1)]); }\nvoid loop() {}\n', [null, 0, 'data section exceeds available space in board', 'F()']],
  ])('explains %s', async (_what, code, [file, line, text, hint]) => {
    const result = failed(await tools.build(sketchOf({ 'sketch.ino': code }), 'arduino:avr:uno'));
    expect(result.reason).toBe('errors');
    expect(result.issues[0]).toMatchObject({ level: 'error', file, line, text, hint: expect.stringContaining(hint as string) });
    expect(JSON.stringify(result)).not.toContain(folder);
  }, 60_000);

  it('lists a curly quote once, and a text that is never closed once', async () => {
    const curly = failed(await tools.build(sketchOf({ 'sketch.ino': 'void setup() {\n  Serial.println(“hi”);\n}\nvoid loop() {}\n' }), 'arduino:avr:uno'));
    expect(curly.issues.map((i) => [i.text, i.hint])).toEqual([
      ["stray '\\342' in program", expect.stringContaining('curly quote')],
      ["'hi' was not declared in this scope", expect.stringContaining('strange character on the same line')],
    ]);
    const open = failed(await tools.build(sketchOf({ 'sketch.ino': 'void setup() {\n  Serial.println("hi);\n}\nvoid loop() {}\n' }), 'arduino:avr:uno'));
    expect(open.issues.filter((i) => i.text.startsWith('missing terminating')).map((i) => i.level)).toEqual(['error']);
  }, 60_000);

  it('warns about a mistake that still builds', async () => {
    const result = await tools.build(sketchOf({ 'sketch.ino': 'int led = 13;\nvoid setup() {\n  if (led = 5) {\n    pinMode(led, OUTPUT);\n  }\n}\nvoid loop() {}\n' }), 'arduino:avr:uno');
    expect(result.ok).toBe(true);
    expect(result.issues).toMatchObject([{ level: 'warning', file: 'sketch.ino', line: 3, hint: expect.stringContaining('write ==') }]);
  }, 60_000);

  it('builds for debugging: a program of its own that is never uploaded, with the lines, the variables and the way back', async () => {
    const sketch = await debugSketch();
    const built = async (options?: { debug: boolean }): Promise<Extract<BuildResult, { ok: true }>> => {
      const result = await tools.build(sketch, 'arduino:avr:uno', options);
      if (!result.ok) throw new Error(`The build failed: ${result.text} ${JSON.stringify(result.issues)}`);
      return result;
    };
    const plain = await built();
    const debug = await built({ debug: true });
    expect(plain.debug).toBeUndefined();
    // The stored sample of the other tests is this very build. If this fails after a change, run samples/debug/build.ts.
    expect(debug.debug).toEqual(debugInfoOf(new Uint8Array(await readFile(join(DEBUG_SAMPLE, 'debug.elf'))), DEBUG_SOURCE));
    expect(debug.debug!.files).toEqual(['helper.cpp', 'sketch.ino', 'more.ino']);
    // Line 35 of sketch.ino is `int doubled = twice(count);`, and line 5 of helper.cpp `int result = value * 2;`.
    const starts = (file: string): number[] => debug.debug!.lines.filter((l) => l.start && debug.debug!.files[l.file] === file).map((l) => l.line);
    expect(starts('sketch.ino')).toEqual(expect.arrayContaining([26, 30, 35, 36, 37, 38, 40, 41, 42, 43, 44]));
    expect(starts('helper.cpp')).toEqual(expect.arrayContaining([5, 6, 11, 12, 13]));
    expect(debug.debug!.functions.find((f) => f.name === 'loop')!.variables.map((v) => v.name)).toEqual(['kept', 'doubled', 'i', 'inner']);
    expect(debug.debug!.globals.map((g) => g.name)).toEqual(expect.arrayContaining(['count', 'ratio', 'grid', 'last', 'name']));
    expect(debug.issues).toEqual(plain.issues);
    expect(JSON.stringify(debug)).not.toContain(folder);
    expect(JSON.stringify(debug)).not.toContain(homedir());

    // The user's code is not optimised, so the program is bigger, and it is not the one for the board.
    expect(debug.hex).toMatch(/^:[0-9A-F]+\r?\n/);
    expect(debug.hex).not.toBe(plain.hex);
    expect(debug.flash.used).toBeGreaterThan(plain.flash.used);
    expect(debug.flash.used).toBeLessThan(plain.flash.used + 2000);
    expect(tools.programFolder(debug.program, 'arduino:avr:uno')).toBeUndefined();
    expect(tools.programFolder(plain.program, 'arduino:avr:uno')).toBeUndefined();
    // A plain build after it is the same program as before it, and that one can be uploaded.
    const again = await built();
    expect(again.hex).toBe(plain.hex);
    expect(await readFile(join(tools.programFolder(again.program, 'arduino:avr:uno')!, 'sketch.ino.hex'), 'utf8')).toBe(plain.hex);
    // The Nano is debugged the same way.
    const nano = await tools.build(sketch, 'arduino:avr:nano', { debug: true });
    expect(nano.ok && nano.debug?.lines).toEqual(debug.debug!.lines);
  }, 120_000);

  it('gives the errors of a build for debugging with the lines as the user wrote them', async () => {
    const sketch = sketchOf({
      'sketch.ino': '#include "pins.h"\nvoid setup() {\n  pinMode(LED, OUTPUT)\n  Serial.begin(9600);\n  helper();\n}\nvoid loop() {\n  digitalwrite(LED, HIGH);\n}\n',
      'extra.ino': '// a second file\n\nvoid helper() {\n  undefinedThing();\n}\n',
      'part.cpp': '#include <Arduino.h>\nint part() {\n  return nothing;\n}\n',
      'pins.h': '#define LED 13\n',
    });
    const plain = failed(await tools.build(sketch, 'arduino:avr:uno'));
    const debug = failed(await tools.build(sketch, 'arduino:avr:uno', { debug: true }));
    // The compiler works on the files side by side, so their order is not always the same.
    const inOrder = (result: typeof plain): unknown[] => result.issues.map((issue) => [issue.file, issue.line, issue.column, issue.text, issue.hint]).sort();
    expect(inOrder(plain).map((issue) => (issue as unknown[]).slice(0, 4))).toEqual([
      ['extra.ino', 4, 3, "'undefinedThing' was not declared in this scope"],
      ['part.cpp', 3, 10, "'nothing' was not declared in this scope"],
      ['sketch.ino', 4, 3, "expected ';' before 'Serial'"],
      ['sketch.ino', 8, 3, "'digitalwrite' was not declared in this scope"],
    ]);
    expect(inOrder(debug)).toEqual(inOrder(plain));
    expect(debug.text).toBe(plain.text);
  }, 60_000);

  it('says that a pack is missing, and that a board does not exist', async () => {
    const blink = sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' });
    expect(failed(await tools.build(blink, 'nosuchmaker:nosucharch:board'))).toMatchObject({ reason: 'no-pack' });
    expect(failed(await tools.build(blink, 'arduino:avr:nosuch'))).toMatchObject({ reason: 'failed', text: 'Invalid FQBN: board arduino:avr:nosuch not found' });
  }, 60_000);

  it('lists the pack, its boards and their USB numbers, without changing anything', async () => {
    const packs = await tools.packs();
    const avr = packs.find((pack) => pack.id === 'arduino:avr')!;
    expect(avr.installed).toMatch(/^\d+\.\d+\.\d+$/);
    expect(avr.name).toBe('Arduino AVR Boards');
    expect(avr.boards).toContainEqual({ id: 'arduino:avr:uno', name: 'Arduino UNO' });
    expect(avr.boards).toContainEqual({ id: 'arduino:avr:nano', name: 'Arduino Nano' });
    expect(await tools.usbBoards()).toContainEqual({ vid: 0x2341, pid: 0x0043, board: 'arduino:avr:uno', name: 'Arduino UNO' });
    expect(await tools.libraries('')).toEqual([]);
  }, 60_000);

  it.skipIf(!existsSync(join(SOURCE, 'library_index.json')))('finds a library in the stored list, and takes a search text as text', async () => {
    const found = await tools.libraries('Servo');
    expect(found.find((library) => library.name === 'Servo')).toMatchObject({ author: expect.stringContaining('Arduino'), installed: null, newest: expect.stringMatching(/^\d+\.\d+\.\d+$/) });
    expect(found.length).toBeLessThanOrEqual(100);
    // If this were taken as an option, arduino-cli would print its help in place of a list, and this would throw.
    expect((await tools.libraries('--help')).length).toBeGreaterThan(0);
  }, 60_000);
});

describe.skipIf(why !== '')('the real arduino-cli, from nothing', () => {
  it('is kept from the internet when the user did not ask for it', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'anu-real-'));
    const tools = new Tools({ home: folder, tell: () => {} });
    try {
      // With no lists on the disk arduino-cli tries to fetch them by itself. That is what must not get out.
      const answer = await tools.cli.json(['core', 'list']);
      expect(JSON.stringify(answer?.json?.warnings)).toContain('127.0.0.1:9');
      await expect(access(join(folder, 'data', 'package_index.json'))).rejects.toThrow();
      // And Anu still has something to offer.
      expect((await tools.packs()).map((pack) => pack.id)).toEqual(['arduino:avr']);
      await expect(tools.libraries('servo')).rejects.toThrow('not on this computer yet');
    } finally {
      tools.close();
      await rm(folder, { recursive: true, force: true });
    }
  }, 60_000);

  it('stops a build with all its compilers', async () => {
    const folder = await home();
    const tools = new Tools({ home: folder, tell: () => {} });
    /** Every process on this computer that was started with our folder in its command line. */
    const ours = async (): Promise<string[]> => {
      const found: string[] = [];
      for (const pid of (await readdir('/proc')).filter((name) => /^\d+$/.test(name))) {
        const line = await readFile(`/proc/${pid}/cmdline`, 'utf8').catch(() => '');
        if (line.includes(folder)) found.push(line.split('\0')[0]!);
      }
      return found;
    };
    try {
      // A program long enough to keep the compiler busy for seconds: thousands of small functions.
      const long = Array.from({ length: 12_000 }, (_, i) => `int f${i}(int x) { return x * ${i} + (x >> ${i % 7}) + f${Math.max(0, i - 1)}(x); }`).join('\n');
      const building = tools.build(sketchOf({ 'sketch.ino': `${long}\nvoid setup() { Serial.begin(9600); Serial.print(f11999(analogRead(0))); }\nvoid loop() {}\n` }), 'arduino:avr:uno');
      // How soon the compiler starts depends on how busy this computer is, and is not what is tested. A build that ended first is a failure at once.
      let ended = false;
      void building.finally(() => (ended = true));
      await expect.poll(async () => ended || (await ours()).some((program) => /avr-g(cc|\+\+)$/.test(program)), { timeout: 60_000, interval: 20 }).toBe(true);
      expect(ended).toBe(false);
      tools.stop();
      expect(await building).toMatchObject({ ok: false, reason: 'stopped' });
      await expect.poll(ours, { timeout: 5000 }).toEqual([]);
    } finally {
      tools.close();
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 100_000);
});

// Really downloads about 35 MB from Arduino. Run it with ANU_TEST_NETWORK=1 when the download itself is to be proven.
describe.skipIf(process.env.ANU_TEST_NETWORK !== '1' || process.platform !== 'linux')('the real download', () => {
  it('fetches arduino-cli, checks it, and fetches the lists', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'anu-net-'));
    const events: CodeEvent[] = [];
    // Only our own copy counts, so the one already on this computer does not hide the download.
    const tools = new Tools({ home: folder, tell: (event) => events.push(event), find: (folders) => findCli(folders, { PATH: '' }) });
    try {
      expect(await tools.tools()).toBeNull();
      expect(await tools.getTools()).toEqual({ ok: true });
      expect(await tools.tools()).toEqual({ version: '1.5.1' });
      expect(events.some((event) => event.type === 'progress' && event.share === 1)).toBe(true);
      expect(await readdir(join(folder, 'data'))).toEqual(expect.arrayContaining(['package_index.json', 'library_index.json']));
      expect((await tools.packs()).find((pack) => pack.id === 'arduino:avr')).toMatchObject({ installed: null, download: expect.any(Number) });
      expect((await tools.libraries('Servo')).some((library) => library.name === 'Servo')).toBe(true);
    } finally {
      tools.close();
      await rm(folder, { recursive: true, force: true });
    }
  }, 300_000);
});
