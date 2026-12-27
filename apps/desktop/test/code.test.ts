import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BuildResult, CodeEvent } from '@anu/contract';
import { hider } from '@anu/build';
import { bench, DEBUG_SAMPLE, type Bench } from '@anu/build/testing';
import { Devices } from '@anu/devices';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CODE_CALLS } from '../src/bridge.ts';
import { cleaned, cleanedEvent, codeCalls, sketchOf } from '../src/code.ts';
import { Trust } from '../src/trust.ts';
import { plug, unplug } from '../../../packages/devices/test/bench.ts';

let b: Bench;
let devices: Devices;
let trust: Trust;
let calls: ReturnType<typeof codeCalls>;
/** What the user answers to "do you trust it?", and what they were asked. */
let answer: boolean;
let asked: string[];
/** What happens while the question whether a board may be erased stands there. */
let meanwhile: () => Promise<unknown>;
const BLINK = { 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' };
const GOOD = { compile: { out: { success: true, builder_result: {} }, hex: ':00000001FF\n' } };
const started = async (word: string): Promise<number> => (await b.calls()).filter((call) => call.args.includes(word)).length;

beforeEach(async () => {
  b = await bench();
  const system = { sys: join(b.home, 'sys'), dev: join(b.home, 'dev'), rules: join(b.home, 'rules.d') };
  await mkdir(join(system.sys, 'class', 'tty'), { recursive: true });
  await mkdir(system.dev);
  devices = new Devices({ tools: b.tools, tell: () => {}, system, platform: 'linux', roots: async () => [] });
  trust = new Trust(join(b.home, 'trusted.json'));
  answer = false;
  asked = [];
  meanwhile = async () => {};
  calls = codeCalls({
    tools: b.tools,
    devices,
    trust,
    hide: hider(b.tools.cli.folders),
    askTrust: async (folder) => {
      asked.push(folder);
      return answer;
    },
    askErase: async (firmware, place) => {
      asked.push(`${firmware.name} on ${place}`);
      await meanwhile();
      return answer;
    },
  });
});
afterEach(async () => {
  await devices.close();
  await b.close();
});

it('answers every call the bridge can make, and no other', () => {
  expect(Object.keys(calls).sort()).toEqual([...CODE_CALLS].sort());
});

describe('the question before firmware is written to a board', () => {
  const system = () => ({ sys: join(b.home, 'sys'), dev: join(b.home, 'dev'), rules: join(b.home, 'rules.d') });
  let wrote: string[];
  beforeEach(async () => {
    wrote = [];
    devices.installFirmware = async (id, port) => (wrote.push(`${id} ${port}`), { ok: true });
    await plug(system(), '1-1', '10c4', 'ea60', 'ttyUSB0', 'USB to UART');
  });

  it('is asked by the main process each time, with the board and the port, and without a yes nothing is written', async () => {
    expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB0')).toEqual({ ok: false, text: 'Nothing was written. The board is as it was.' });
    expect(wrote).toEqual([]);
    answer = true;
    expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB0')).toEqual({ ok: true });
    expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB0')).toEqual({ ok: true });
    expect(wrote).toEqual(['ESP32_GENERIC ttyUSB0', 'ESP32_GENERIC ttyUSB0']);
    expect(asked).toHaveLength(3);
    for (const question of asked) expect(question).toMatch(/^ESP32 on .*\(ttyUSB0\)$/);
  });

  it('is not asked for a firmware or a board that is not there', async () => {
    answer = true;
    expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB1')).toMatchObject({ ok: false });
    expect(await calls.installFirmware!('NOTHING', 'ttyUSB0')).toMatchObject({ ok: false });
    expect([asked, wrote]).toEqual([[], []]);
  });

  it('counts for the board it was asked about only, and stands there once', async () => {
    answer = true;
    meanwhile = async () => {
      expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('already asked') });
      await unplug(system(), '1-1', 'ttyUSB0');
    };
    expect(await calls.installFirmware!('ESP32_GENERIC', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('not there') });
    expect(asked).toHaveLength(1);
    expect(wrote).toEqual([]);
  });
});

describe('the question before the first build of somebody else’s project', () => {
  it('is not asked for the user’s own work', async () => {
    await b.plan(GOOD);
    expect(await calls.build!(BLINK, 'arduino:avr:uno')).toMatchObject({ ok: true, hex: ':00000001FF\n' });
    expect(asked).toEqual([]);
  });

  it('builds nothing until the user says yes, and then does not ask again', async () => {
    await b.plan(GOOD);
    await mkdir(join(b.home, 'Downloaded'));
    await trust.opened({ folder: join(b.home, 'Downloaded'), id: 'Downloaded' });
    expect(await calls.build!(BLINK, 'arduino:avr:uno')).toEqual({ ok: false, reason: 'stopped', issues: [], text: 'Not built. Anu builds this project only after you say that you trust it.' });
    expect(await started('compile')).toBe(0);
    expect(asked).toEqual(['Downloaded']);
    answer = true;
    expect(await calls.build!(BLINK, 'arduino:avr:uno')).toMatchObject({ ok: true });
    expect(await calls.build!(BLINK, 'arduino:avr:uno')).toMatchObject({ ok: true });
    expect(asked).toEqual(['Downloaded', 'Downloaded']);
    expect(await started('compile')).toBe(2);
  });

  it('asks once when two builds are wanted at the same moment', async () => {
    await b.plan(GOOD);
    await mkdir(join(b.home, 'Downloaded'));
    await trust.opened({ folder: join(b.home, 'Downloaded'), id: 'Downloaded' });
    answer = true;
    await Promise.all([calls.build!(BLINK, 'arduino:avr:uno'), calls.build!(BLINK, 'arduino:avr:uno')]);
    expect(asked).toEqual(['Downloaded']);
  });

  it('is asked before a Python program goes to a real board too: a board can be a keyboard', async () => {
    await mkdir(join(b.home, 'Downloaded'));
    await trust.opened({ folder: join(b.home, 'Downloaded'), id: 'Downloaded' });
    for (const call of [calls.runPython!, calls.savePython!]) expect(await call({ 'main.py': '' }, 'ttyACM0')).toEqual({ ok: false, text: 'Not sent. Anu puts this project on a board only after you say that you trust it.' });
    expect(asked).toEqual(['Downloaded', 'Downloaded']);
    answer = true;
    // Now it is only the board that is missing.
    expect(await calls.runPython!({ 'main.py': '' }, 'ttyACM0')).not.toMatchObject({ text: expect.stringContaining('trust') });
    expect(await calls.savePython!({ 'main.py': '' }, 'ttyACM0')).not.toMatchObject({ text: expect.stringContaining('trust') });
    expect(asked).toHaveLength(3);
  });

  it('is not asked for something that cannot be built anyway', async () => {
    await mkdir(join(b.home, 'Downloaded'));
    await trust.opened({ folder: join(b.home, 'Downloaded'), id: 'Downloaded' });
    expect(await calls.build!({ '../x.ino': '' }, 'arduino:avr:uno')).toMatchObject({ ok: false, reason: 'failed' });
    expect(asked).toEqual([]);
  });
});

it('hands over the file for a Pico as the bytes it is', async () => {
  const uf2 = join(b.home, 'build', 'out', 'sketch.ino.uf2');
  await b.plan({ compile: { ...GOOD.compile, write: { '../build/out/sketch.ino.uf2': 'UF2 with a path inside: ' + b.home } } });
  const result = (await calls.build!(BLINK, 'arduino:mbed_rp2040:pico')) as BuildResult;
  expect(result).toMatchObject({ ok: true, hex: null });
  expect(result.ok && result.uf2).toBeInstanceOf(Uint8Array);
  expect(Buffer.from((result.ok && result.uf2) || []).equals(await readFile(uf2))).toBe(true);
});

describe('what the window sends is checked', () => {
  const hostile: unknown[] = [undefined, null, 0, 7, true, '', '--help', '-x', '../..', '/etc/passwd', 'a\u0000b', 'x'.repeat(5000), [], ['arduino:avr:uno'], {}, { toString: 'x' }, { length: 3 }];

  it.each([
    ['a path as a name', { 'sketch.ino': '', '../../.bashrc.h': '' }],
    ['a folder', { 'sketch.ino': '', 'sub/x.h': '' }],
    ['another kind of file', { 'sketch.ino': '', 'Makefile': '' }],
    ['text that is not text', { 'sketch.ino': { toString: 'x' } }],
    ['a list', ['sketch.ino']],
    ['too many files', Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`f${i}.h`, '']))],
    ['a name that every object has', JSON.parse('{"sketch.ino":"","__proto__":{"x.ino":""}}')],
    ['something that is not plain data', new Map([['sketch.ino', '']])],
    ['nothing', undefined],
  ])('a sketch with %s is not built', async (_what, sketch) => {
    expect(await calls.build!(sketch, 'arduino:avr:uno')).toMatchObject({ ok: false, reason: 'failed', issues: [] });
    expect(await started('compile')).toBe(0);
  });

  it('a build is for the debugger only when the window says exactly that, and tells no path then either', async () => {
    await b.plan({ compile: { ...GOOD.compile, elf: join(DEBUG_SAMPLE, 'debug.elf') } });
    const forDebug = async (): Promise<number> => (await b.calls()).filter((call) => call.args.includes('--build-property')).length;
    for (const options of [undefined, null, true, 'debug', 1, [], [{ debug: true }], { debug: 'true' }, { debug: 1 }, { Debug: true }]) {
      const built = await calls.build!(BLINK, 'arduino:avr:uno', options);
      expect(built).toMatchObject({ ok: true, hex: ':00000001FF\n' });
      expect(built).not.toHaveProperty('debug');
    }
    expect(await forDebug()).toBe(0);
    const result = (await calls.build!(BLINK, 'arduino:avr:uno', { debug: true, board: '--help' })) as BuildResult;
    expect(await forDebug()).toBe(1);
    expect(result).toMatchObject({ ok: true, hex: ':00000001FF\n', debug: { files: [], lines: [], globals: [] } });
    // The program of the sample was built somewhere else: its functions are known by name, and none of its files is ours.
    const { functions } = (result.ok && result.debug) || { functions: [] };
    expect(functions.map((f) => f.name)).toEqual(expect.arrayContaining(['loop', 'setup', 'main']));
    expect(functions.every((f) => f.file === -1 && f.line === 0 && f.variables.length === 0)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/anu-debug-sample|\/tmp\/|\/home\//);
    expect(JSON.stringify(result)).not.toContain(b.home);
  });

  it('a board that is no board is not built', async () => {
    for (const board of hostile) expect(await calls.build!(BLINK, board)).toMatchObject({ ok: false, reason: 'failed' });
    expect(await started('compile')).toBe(0);
  });

  it('nothing is installed, removed, uploaded or opened for a name that is no name', async () => {
    await b.plan({ 'core search': { out: { platforms: [] } }, 'lib list': { out: { installed_libraries: [] } } });
    for (const bad of hostile) {
      expect(await calls.installPack!(bad)).toMatchObject({ ok: false });
      expect(await calls.removePack!(bad)).toMatchObject({ ok: false });
      if (bad !== '7' && bad !== 7) expect(await calls.installLibrary!(bad)).toMatchObject({ ok: false });
      expect(await calls.removeLibrary!(bad)).toMatchObject({ ok: false });
      expect(await calls.upload!(bad, 'arduino:avr:uno', 'ttyUSB0')).toMatchObject({ ok: false });
      expect(await calls.installFirmware!(bad, 'ttyUSB0')).toMatchObject({ ok: false });
      expect(await calls.installFirmware!('ESP32_GENERIC', bad)).toMatchObject({ ok: false });
      for (const call of [calls.runPython!, calls.savePython!]) {
        expect(await call(bad, 'ttyUSB0')).toMatchObject({ ok: false });
        expect(await call({ 'main.py': '' }, bad)).toMatchObject({ ok: false });
        expect(await call({ 'main.py': '', '../boot.py': '' }, 'ttyUSB0')).toMatchObject({ ok: false });
      }
      expect(await calls.upload!('program', bad, 'ttyUSB0')).toMatchObject({ ok: false });
      expect(await calls.upload!('program', 'arduino:avr:uno', bad)).toMatchObject({ ok: false });
      expect(await calls.openSerial!(bad, 9600)).toMatchObject({ ok: false });
      expect(await calls.openSerial!('ttyUSB0', bad)).toMatchObject({ ok: false });
      await calls.writeSerial!(bad);
      if (bad !== null) await expect(calls.examine!(bad, 'arduino:avr:uno')).rejects.toThrow('cannot be examined');
      await expect(calls.examine!(null, bad)).rejects.toThrow('cannot be examined');
    }
    for (const bad of [undefined, null, 7, [], {}, 'a\u0000b', 'x'.repeat(5000)]) await expect(calls.libraries!(bad)).rejects.toThrow('cannot be searched');
    for (const word of ['install', 'uninstall', 'upload', 'monitor', 'search --']) expect(await started(word)).toBe(0);
  });

  it('reads a sketch only from plain data', () => {
    expect(sketchOf(BLINK)).toEqual(new Map(Object.entries(BLINK)));
    expect(sketchOf(Object.assign(Object.create(null) as object, BLINK))).toEqual(new Map(Object.entries(BLINK)));
    // Only what the object holds itself counts, and only a plain object is looked at.
    expect(sketchOf(Object.create({ 'sketch.ino': '' }))).toBeUndefined();
    expect(sketchOf(new (class Sketch {})())).toBeUndefined();
  });
});

describe('nothing that goes to the window says where things are', () => {
  it('not in a build’s answer, however deep', async () => {
    const secret = `${homedir()}/secret`;
    await b.plan({
      compile: {
        code: 1,
        out: { success: false, error: `Error during build: ${secret}`, compiler_err: '', builder_result: { diagnostics: [{ severity: 'ERROR', message: `expected ';' in ${b.home}/build/sketch/sketch.ino near ${secret}`, file: '$SKETCH/sketch.ino', line: 1, column: 1 }] } },
      },
    });
    const result = (await calls.build!(BLINK, 'arduino:avr:uno')) as BuildResult;
    expect(result).toMatchObject({ ok: false, reason: 'errors', issues: [{ file: 'sketch.ino', text: "expected ';' in sketch.ino near ~/secret" }] });
    expect(JSON.stringify(result)).not.toContain(homedir());
    expect(JSON.stringify(result)).not.toContain(b.home);
  });

  it('not in what arduino-cli says about an install or an upload', async () => {
    await b.plan({ 'lib install': { err: `Error installing Servo: moving extracted archive to destination dir: open ${b.home}/user/libraries/Servo: permission denied\n`, code: 1 } });
    await writeFile(join(b.home, 'data', 'library_index.json'), '{}');
    const outcome = await calls.installLibrary!('Servo');
    expect(outcome).toEqual({ ok: false, text: 'Error installing Servo: moving extracted archive to destination dir: open libraries/Servo: permission denied' });
  });

  it('not in the news about work that is going on, but the program and the board’s own words are left as they are', () => {
    const hide = hider(b.tools.cli.folders);
    const news: CodeEvent = { type: 'progress', text: `Unpacking into ${b.home}/data/packages`, share: null };
    expect(cleanedEvent(news, hide)).toEqual({ type: 'progress', text: 'Unpacking into packs/packages', share: null });
    const said: CodeEvent = { type: 'serial', text: `the board prints ${b.home} if it likes` };
    expect(cleanedEvent(said, hide)).toBe(said);
    expect(cleaned({ a: [{ b: `${homedir()}/x` }], n: 5, none: null }, hide)).toEqual({ a: [{ b: '~/x' }], n: 5, none: null });
  });
});
