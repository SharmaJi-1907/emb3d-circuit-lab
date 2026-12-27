// MicroPython on a pretend board, over a pretend helper for serial ports. Not one of these tests has seen a real board.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { CodeEvent } from '@anu/contract';
import { bench, sketchOf, type Bench } from '@anu/build/testing';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Devices, findHelper, takeAnswers, type System } from '../src/index.ts';
import { bytesLiteral } from '../src/python.ts';
import { fakeLine, plug, type FakeLine } from './bench.ts';

let b: Bench;
let line: FakeLine;
let devices: Devices;
let system: System;
beforeEach(async () => {
  b = await bench();
  system = { sys: join(b.home, 'sys'), dev: join(b.home, 'dev'), rules: join(b.home, 'rules.d') };
  await mkdir(system.dev, { recursive: true });
  await plug(system, '1-1', '2e8a', '0005', 'ttyACM0', 'Board in FS mode');
  line = await fakeLine(b.home);
  await line.plan({ board: 'python' });
  devices = new Devices({ tools: b.tools, tell: (event) => b.events.push(event), system, platform: 'linux', roots: async () => [] });
});
afterEach(async () => {
  await devices.close();
  await b.close();
});

const said = (): string => b.events.flatMap((event) => (event.type === 'serial' ? [event.text] : [])).join('');
const ended = (): Extract<CodeEvent, { type: 'python-ended' }>[] => b.events.filter((event) => event.type === 'python-ended');
const ran = async (): Promise<string[]> => (await line.heard()).flatMap((what) => (typeof what === 'object' && what !== null && 'ran' in what ? [String(what.ran)] : []));
const kept = async (): Promise<Record<string, string>> => JSON.parse((await line.file('files.json')).toString()) as Record<string, string>;

describe('running Python on a board', () => {
  it('runs main.py without keeping it, shows what it prints, and tells its end', async () => {
    const files = sketchOf({ 'main.py': "print('hello')\nprint('it is 21 °C')\n" });
    expect(await devices.runPython(files, 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(ended).toEqual([{ type: 'python-ended', issues: [] }]);
    expect(said()).toContain('hello\r\nit is 21 °C\r\n');
    // None of our own talk with the board is shown.
    expect(said()).not.toMatch(/raw REPL|soft reboot|OK/);
    expect(await ran()).toEqual(["print('hello')\nprint('it is 21 °C')\n"]);
    await expect.poll(said).toContain('>>> ');
    // Afterwards the user can type to the board.
    devices.writeSerial('1+1');
    await expect.poll(said).toMatch(/>>> 1\+1$/);
    expect((await line.heard()).slice(0, 3)).toEqual(['HELLO 1 "Anu"', 'CONFIGURE baudrate 115200', `OPEN HOST ${join(system.dev, 'ttyACM0')}`]);
  });

  it('speaks with an older MicroPython, which cannot say when it has had enough', async () => {
    await line.plan({ board: 'python', old: true });
    const files = { 'main.py': `print('${'é'.repeat(300)}')`, 'tools.py': 'x = 1' };
    expect(await devices.runPython(sketchOf(files), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(said).toContain(`${'é'.repeat(300)}\r\n`);
    expect(await kept()).toEqual({ 'tools.py': 'x = 1' });
  });

  it('copies the other files first, and only those that are not there yet in the same words', async () => {
    const long = `# ${'grün '.repeat(200)}\nx = 'it\\'s'\n`;
    const files = { 'main.py': "print('one')", 'tools.py': long, 'old.h': 'int x;' };
    expect(await devices.runPython(sketchOf(files), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(ended).toHaveLength(1);
    expect(Object.keys(await kept())).toEqual(['tools.py']);
    expect(Buffer.from((await kept())['tools.py']!, 'latin1').toString('utf8')).toBe(long);
    const before = (await ran()).length;
    expect(await devices.runPython(sketchOf(files), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(ended).toHaveLength(2);
    // Its checksum was asked for, nothing was written.
    expect((await ran()).slice(before).filter((code) => code.includes('.write('))).toEqual([]);
  });

  it('shows an error at its file and line', async () => {
    await devices.runPython(sketchOf({ 'main.py': "print('a')\nraise ValueError('invalid pin')" }), 'ttyACM0');
    await expect.poll(ended).toEqual([{ type: 'python-ended', issues: [{ level: 'error', file: 'main.py', line: 2, column: 1, text: 'ValueError: invalid pin', hint: expect.any(String) }] }]);
    // The user reads it in the serial monitor too.
    expect(said()).toContain('Traceback (most recent call last)');
  });

  it('stops a program that never ends, which is no error', async () => {
    expect(await devices.stopPython()).toMatchObject({ ok: false });
    await devices.runPython(sketchOf({ 'main.py': "print('on')\nwhile True: pass" }), 'ttyACM0');
    await expect.poll(said).toContain('on\r\n');
    expect(ended()).toEqual([]);
    expect(await devices.stopPython()).toEqual({ ok: true });
    await expect.poll(ended).toEqual([{ type: 'python-ended', issues: [] }]);
  });

  it('starts anew while a program runs', async () => {
    await devices.runPython(sketchOf({ 'main.py': "print('first')\nwhile True: pass" }), 'ttyACM0');
    await expect.poll(said).toContain('first');
    expect(await devices.runPython(sketchOf({ 'main.py': "print('second')" }), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(said).toContain('second');
  });

  it('interrupts a program that started with the board, and asks again when the first time did not help', async () => {
    await line.plan({ board: 'python', starts: 'while True: pass', deaf: 2 });
    expect(await devices.runPython(sketchOf({ 'main.py': "print('mine')" }), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(said).toContain('mine');
  }, 15_000);
});

describe('keeping Python on a board', () => {
  it('keeps every file and starts the board anew with them', async () => {
    const files = sketchOf({ 'main.py': "print('at power')", 'tools.py': 'x = 1' });
    expect(await devices.savePython(files, 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(ended).toEqual([{ type: 'python-ended', issues: [] }]);
    expect(said()).toContain('at power');
    expect(await kept()).toEqual({ 'main.py': "print('at power')", 'tools.py': 'x = 1' });
  });

  it('finds the error of a program that started with the board', async () => {
    await devices.savePython(sketchOf({ 'main.py': "raise RuntimeError('no sensor')" }), 'ttyACM0');
    await expect.poll(ended).toMatchObject([{ issues: [{ file: 'main.py', line: 1, text: 'RuntimeError: no sensor' }] }]);
  });

  it.each([
    [{ full: true }, 'It said: OSError: [Errno 28] ENOSPC'],
    [{ garble: true }, 'did not arrive as it was sent'],
  ])('leaves the old program alone when the new one does not arrive: %j', async (trouble, text) => {
    expect(await devices.savePython(sketchOf({ 'main.py': "print('old')" }), 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(ended).toHaveLength(1);
    await devices.closeSerial();
    await line.plan({ board: 'python', ...trouble });
    expect(await devices.savePython(sketchOf({ 'main.py': "print('new')" }), 'ttyACM0')).toMatchObject({ ok: false, text: expect.stringContaining(text) });
    expect((await kept())['main.py']).toBe("print('old')");
  });
});

describe('when it does not work', () => {
  const blink = sketchOf({ 'main.py': "print('x')" });

  it('says that a board without MicroPython needs it first', async () => {
    await line.plan({ board: 'silent' });
    expect(await devices.runPython(blink, 'ttyACM0')).toMatchObject({ ok: false, text: expect.stringContaining('If it has no MicroPython yet') });
    expect(devices.uploading).toBe(false);
  }, 15_000);

  it('says why the port does not open', async () => {
    for (const [refuse, text] of [['Permission denied', 'not allowed'], ['Serial port busy', 'Another program'], ['no such file or directory', 'unplugged']]) {
      await line.plan({ board: 'python', refuse });
      expect(await devices.runPython(blink, 'ttyACM0'), refuse).toMatchObject({ ok: false, text: expect.stringContaining(text!) });
    }
  });

  it('closes the port again when another program connected in place of the helper', async () => {
    await line.plan({ board: 'python', intruder: true });
    for (let i = 0; i < 3; i++) {
      expect(await devices.runPython(sketchOf({ 'main.py': '' }), 'ttyACM0')).toEqual({ ok: false, text: 'Another program tried to listen to the port, so it was closed.' });
    }
    expect(await ran()).toEqual([]);
  });

  it('tells the window when the board is pulled out', async () => {
    await line.plan({ board: 'python', pullOut: 1500 });
    await devices.runPython(sketchOf({ 'main.py': 'while True: pass' }), 'ttyACM0');
    await expect.poll(() => b.events.at(-1), { timeout: 5000 }).toEqual({ type: 'serial-closed', text: 'The port is gone. Was the board unplugged?' });
    expect(await devices.stopPython()).toMatchObject({ ok: false });
  });

  it('says that the helper comes with the build tools', async () => {
    const bare = await bench();
    const other = new Devices({ tools: bare.tools, tell: () => {}, system, platform: 'linux', roots: async () => [] });
    expect(await other.runPython(blink, 'ttyACM0')).toMatchObject({ ok: false, text: expect.stringContaining('Get the build tools first') });
    await bare.close();
  });

  it.each(['ttyACM7', '/dev/ttyACM0', 'ttyACM0 x', 'COM3', ''])('never opens %j', async (port) => {
    expect(await devices.runPython(blink, port)).toMatchObject({ ok: false });
    expect(await line.heard()).toEqual([]);
  });

  it('needs a main.py', async () => {
    expect(await devices.runPython(sketchOf({ 'tools.py': 'x = 1' }), 'ttyACM0')).toEqual({ ok: false, text: 'There is no main.py to run.' });
  });

  it('gives the port to the monitor of arduino-cli, and takes it back', async () => {
    await devices.runPython(sketchOf({ 'main.py': 'while True: pass' }), 'ttyACM0');
    expect(await devices.openSerial('ttyACM0', 9600)).toEqual({ ok: true });
    await expect.poll(said).toContain('baudrate=9600');
    expect(await devices.runPython(blink, 'ttyACM0')).toEqual({ ok: true });
    await expect.poll(said).toContain('x\r\n');
    expect(b.events.some((event) => event.type === 'serial-closed')).toBe(false);
  });
});

describe('the helper for serial ports', () => {
  it('is the newest one, with the name it has on this system', async () => {
    const tools = join(b.home, 'data', 'packages', 'builtin', 'tools', 'serial-monitor');
    await mkdir(join(tools, '0.9.1'));
    await mkdir(join(tools, 'not-a-version'));
    expect(await findHelper(join(b.home, 'data'), 'linux')).toBe(join(tools, '0.15.0', 'serial-monitor'));
    expect(await findHelper(join(b.home, 'data'), 'win32')).toBe(join(tools, '0.15.0', 'serial-monitor.exe'));
  });

  it('gives its answers in pieces of any size', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.record({ eventType: fc.string(), message: fc.string() }), { maxLength: 4 }), fc.integer({ min: 1, max: 9 }), async (answers, size) => {
        const text = answers.map((answer) => `${JSON.stringify(answer, null, 2)}\n`).join('');
        const got: unknown[] = [];
        let rest = '';
        for (let at = 0; at < text.length; at += size) {
          const taken = takeAnswers(rest + text.slice(at, at + size));
          got.push(...taken.answers);
          rest = taken.rest;
        }
        expect(got).toEqual(answers);
      }),
    );
  });
});

it('writes any bytes so that Python reads the same ones, on one line and inside its quotes', async () => {
  await fc.assert(
    fc.asyncProperty(fc.uint8Array(), async (bytes) => {
      const text = bytesLiteral(bytes);
      expect(text).toMatch(/^b'[ -~]*'$/);
      const inside = text.slice(2, -1);
      expect(inside.replace(/\\x[0-9a-f]{2}/g, '')).not.toMatch(/['\\]/);
      expect([...inside.matchAll(/\\x([0-9a-f]{2})|(.)/g)].map(([, code, letter]) => (code === undefined ? letter!.charCodeAt(0) : Number.parseInt(code, 16)))).toEqual([...bytes]);
    }),
  );
});
