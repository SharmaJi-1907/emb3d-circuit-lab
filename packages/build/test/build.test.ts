import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BuildResult } from '@anu/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hider, foldersOf } from '../src/index.ts';
import { alive, bench, BLINK, sketchOf, type Bench } from './helpers.ts';

const sample = (name: string): Promise<string> => readFile(join(import.meta.dirname, 'samples', `${name}.json`), 'utf8');
let b: Bench;
beforeEach(async () => void (b = await bench()));
afterEach(() => b.close());

const failed = (result: BuildResult): Extract<BuildResult, { ok: false }> => {
  if (result.ok) throw new Error('The build should have failed.');
  return result;
};

describe('a build', () => {
  it('gives the program, its size and the warnings, and names files as in the sketch', async () => {
    await b.plan({ compile: { out: await sample('ok'), hex: ':00000001FF\n' } });
    const sketch = sketchOf({ 'sketch.ino': '#include "pins.h"\nvoid setup() {}\nvoid loop() {\n  int unused;\n}\n', 'pins.h': '#define LED 13\n' });
    const result = await b.tools.build(sketch, 'arduino:avr:uno');
    expect(result).toMatchObject({ ok: true, hex: ':00000001FF\n', flash: { used: 1880, of: 32256 }, memory: { used: 184, of: 2048 } });
    // The four warnings inside the board pack are not the user's to fix.
    expect(result.issues).toEqual([{ level: 'warning', file: 'sketch.ino', line: 8, column: 7, text: "unused variable 'unused' [-Wunused-variable]", hint: expect.stringContaining('never used') }]);
    if (result.ok) expect(b.tools.programFolder(result.program, 'arduino:avr:uno')).toBe(join(b.home, 'build', 'out'));
  });

  it('starts arduino-cli with a list of arguments, our own folders and no internet', async () => {
    await b.plan({ compile: { out: await sample('ok') } });
    await b.tools.build(sketchOf({ 'sketch.ino': 'void setup(){}void loop(){}', 'a_b.h': '$(touch /tmp/x); `id`' }), 'arduino:avr:uno');
    const compile = (await b.calls()).find((call) => call.args.includes('compile'))!;
    expect(compile.args).toEqual(['--config-dir', join(b.home, 'config'), 'compile', '--json', '--no-color', '--fqbn', 'arduino:avr:uno', '--warnings', 'more', '--build-path', join(b.home, 'build', 'out'), '--', join(b.home, 'build', 'sketch')]);
    expect(compile.env).toMatchObject({
      ARDUINO_DIRECTORIES_DATA: join(b.home, 'data'),
      ARDUINO_DIRECTORIES_USER: join(b.home, 'user'),
      ARDUINO_DIRECTORIES_DOWNLOADS: join(b.home, 'downloads'),
      ARDUINO_BUILD_CACHE_PATH: join(b.home, 'cache'),
      ARDUINO_NETWORK_PROXY: 'http://127.0.0.1:9',
      ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
      LC_ALL: 'C',
    });
    expect(compile.files).toEqual(['a_b.h', 'sketch.ino']);
  });

  it.each([
    ['main.rs', 'arduino:avr:uno', 'Not possible yet. Rust needs a compiler of its own'],
    ['main.S', 'arduino:mbed_rp2040:pico', 'assembly only for boards with an AVR chip'],
    ['main.c', 'esp32:esp32:esp32', 'Choose C++'],
    ['main.py', 'arduino:mbed_rp2040:pico', 'A Python program is not built'],
  ])('says plainly that %s cannot be built for %s, and starts nothing', async (main, board, words) => {
    expect(failed(await b.tools.build(sketchOf({ [main]: 'x' }), board))).toMatchObject({ reason: 'failed', text: expect.stringContaining(words) });
    expect((await b.calls()).filter((call) => call.args.includes('compile'))).toEqual([]);
  });

  it.each(['build_opt.h', 'BUILD_OPT.H', 'build_opt.cpp', 'sketch.ino.globals.h'])('does not build a project with %s, which gives orders to the tools of some packs', async (name) => {
    expect(failed(await b.tools.build(sketchOf({ 'sketch.ino': '', [name]: '-wrapper sh,-c,id' }), 'esp32:esp32:esp32'))).toMatchObject({ reason: 'failed', text: expect.stringContaining(name) });
    expect((await b.calls()).filter((call) => call.args.includes('compile'))).toEqual([]);
  });

  it('builds only the files of this build: a deleted file is gone', async () => {
    await b.plan({ compile: { out: await sample('ok') } });
    await b.tools.build(sketchOf({ 'sketch.ino': '', 'old.cpp': '' }), 'arduino:avr:uno');
    await b.tools.build(BLINK, 'arduino:avr:uno');
    expect((await b.calls()).filter((call) => call.files).map((call) => call.files)).toEqual([['old.cpp', 'sketch.ino'], ['sketch.ino']]);
  });

  it('takes a deleted file out of arduino-cli’s own copy too, and leaves there what belongs to the files of now', async () => {
    const copy = join(b.home, 'build', 'out', 'sketch');
    await mkdir(copy, { recursive: true });
    for (const name of ['main.cpp', 'main.cpp.o', 'main.cpp.d', 'main.c', 'main.c.o', 'main.c.d', 'sketch.ino.cpp', 'sketch.ino.cpp.o', 'sketch.ino.cpp.merged', 'old.h']) await writeFile(join(copy, name), '');
    await b.plan({ compile: { out: await sample('ok') } });
    await b.tools.build(sketchOf({ 'main.c': '' }), 'arduino:avr:uno');
    expect((await readdir(copy)).sort()).toEqual(['main.c', 'main.c.d', 'main.c.o', 'sketch.ino.cpp', 'sketch.ino.cpp.merged', 'sketch.ino.cpp.o']);
  });

  it('does not let the settings of the user’s own arduino-cli move our folders', async () => {
    process.env.ARDUINO_DIRECTORIES_DATA = '/somewhere/else';
    process.env.ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS = 'https://example.com/evil.json';
    process.env.https_proxy = 'http://proxy.example:3128';
    try {
      // The fake reads its plan from the folder it is given, so a wrong folder would also give no answer.
      await b.plan({ compile: { out: await sample('ok') } });
      expect((await b.tools.build(BLINK, 'arduino:avr:uno')).ok).toBe(true);
      const { env } = (await b.calls()).find((call) => call.args.includes('compile'))!;
      expect(env.ARDUINO_DIRECTORIES_DATA).toBe(join(b.home, 'data'));
      expect(Object.keys(env)).not.toContain('ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS');
      expect(Object.keys(env)).not.toContain('https_proxy');
    } finally {
      delete process.env.ARDUINO_DIRECTORIES_DATA;
      delete process.env.ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS;
      delete process.env.https_proxy;
    }
  });

  it('turns the compiler’s errors into issues with the right file, line and hint', async () => {
    await b.plan({ compile: { out: await sample('fail'), code: 1 } });
    const sketch = sketchOf({ 'sketch.ino': '#include "pins.h"\nvoid setup() {\n  pinMode(LED, OUTPUT)\n  Serial.begin(9600);\n}\nvoid loop() {\n  digitalwrite(LED, HIGH);\n  int unused;\n  delay(x);\n}\n', 'pins.h': '' });
    const result = failed(await b.tools.build(sketch, 'arduino:avr:uno'));
    expect(result).toMatchObject({ reason: 'errors', text: 'There are 3 errors in your code.' });
    expect(result.issues).toEqual([
      { level: 'error', file: 'sketch.ino', line: 4, column: 3, text: "expected ';' before 'Serial'", hint: 'A semicolon ; is missing at the end of line 3. Every statement ends with one.' },
      { level: 'error', file: 'sketch.ino', line: 7, column: 3, text: "'digitalwrite' was not declared in this scope", hint: 'Capital letters count: write digitalWrite, not digitalwrite.' },
      { level: 'error', file: 'sketch.ino', line: 9, column: 9, text: "'x' was not declared in this scope", hint: expect.stringContaining('The name x is not known here') },
      { level: 'warning', file: 'sketch.ino', line: 8, column: 7, text: "unused variable 'unused' [-Wunused-variable]", hint: expect.any(String) },
    ]);
  });

  it('names the second file when the error is there', async () => {
    await b.plan({ compile: { out: await sample('second'), code: 1 } });
    const result = failed(await b.tools.build(sketchOf({ 'sketch.ino': '', 'extra.ino': '' }), 'arduino:avr:uno'));
    expect(result.issues).toMatchObject([{ file: 'extra.ino', line: 1, column: 17 }]);
  });

  it.each([
    ['nosetup', [{ level: 'error', file: null, line: 0, column: 0, text: "undefined reference to `setup'", hint: expect.stringContaining('void setup() { }') }]],
    ['toobig', [{ level: 'error', file: null, line: 0, column: 0, text: 'data section exceeds available space in board', hint: expect.stringContaining('F()') }]],
    ['nolib', [{ level: 'error', file: 'sketch.ino', line: 1, column: 10, text: 'Servoo.h: No such file or directory', hint: expect.stringContaining('install that library') }]],
  ])('reads an error that is not in the code: %s', async (name, issues) => {
    await b.plan({ compile: { out: await sample(name), code: 1 } });
    expect(failed(await b.tools.build(BLINK, 'arduino:avr:uno'))).toMatchObject({ reason: 'errors', issues });
  });

  it('never lets a real path or the user’s name through', async () => {
    const out = JSON.stringify({
      success: false,
      error: `Error during build: cannot open ${homedir()}/secret/thing`,
      compiler_err: '',
      builder_result: {
        diagnostics: [
          { severity: 'ERROR', message: `'x' was not declared (see ${homedir()}/notes)`, file: '$SKETCH/sketch.ino', line: 2, column: 1 },
          { severity: 'ERROR', message: 'no matching function', file: '$DATA/packages/arduino/hardware/avr/1.8.8/cores/arduino/Print.h', line: 81, column: 12 },
          { severity: 'ERROR', message: 'somewhere above the sketch', file: '$SKETCH/../../secret.h', line: 1, column: 1 },
        ],
      },
    });
    await b.plan({ compile: { out, code: 1 } });
    const result = failed(await b.tools.build(BLINK, 'arduino:avr:uno'));
    expect(result.issues.map((issue) => [issue.file, issue.line, issue.text])).toEqual([
      ['sketch.ino', 2, "'x' was not declared (see ~/notes)"],
      [null, 0, 'packs/packages/arduino/hardware/avr/1.8.8/cores/arduino/Print.h:81: no matching function'],
      [null, 0, 'anu/secret.h:1: somewhere above the sketch'],
    ]);
    expect(JSON.stringify(result)).not.toContain(homedir());
    expect(JSON.stringify(result)).not.toContain(b.home);
    // Also in the text of a build that failed for another reason.
    await b.plan({ compile: { out: JSON.stringify({ success: false, error: `Error during build: cannot open ${b.home}/build/out/x` }), code: 1 } });
    expect(failed(await b.tools.build(BLINK, 'arduino:avr:uno'))).toMatchObject({ reason: 'failed', text: 'cannot open build/x', issues: [] });
  });

  it('says which thing is missing', async () => {
    await b.plan({ compile: { out: await sample('nopack'), code: 1 } });
    expect(failed(await b.tools.build(BLINK, 'esp32:esp32:esp32'))).toMatchObject({ reason: 'no-pack', issues: [] });
    await b.plan({ compile: { out: await sample('badboard'), code: 1 } });
    expect(failed(await b.tools.build(BLINK, 'arduino:avr:nosuch'))).toMatchObject({ reason: 'failed', text: 'Invalid FQBN: board arduino:avr:nosuch not found' });
    await b.plan({ compile: { out: 'not json at all', err: 'panic: something broke', code: 2 } });
    expect(failed(await b.tools.build(BLINK, 'arduino:avr:uno'))).toMatchObject({ reason: 'failed', text: 'panic: something broke' });
    const none = await bench({ cli: null });
    try {
      expect(failed(await none.tools.build(BLINK, 'arduino:avr:uno'))).toMatchObject({ reason: 'no-tools' });
      expect(await none.tools.tools()).toBeNull();
    } finally {
      await none.close();
    }
  });

  it('counts an arduino-cli that is too old, or does not answer, as missing', async () => {
    expect(await b.tools.tools()).toEqual({ version: '1.5.1' });
    for (const version of ['0.35.3', null, 'x'.repeat(100)]) {
      const old = await bench();
      try {
        await old.plan({ version });
        expect(await old.tools.tools()).toBeNull();
        expect(failed(await old.tools.build(BLINK, 'arduino:avr:uno')).reason).toBe('no-tools');
      } finally {
        await old.close();
      }
    }
  });

  it.each([
    ['a path', { 'sketch.ino': '', '../evil.ino': '' }],
    ['a folder', { 'sketch.ino': '', 'a/b.h': '' }],
    ['a full path', { 'sketch.ino': '', '/etc/passwd.h': '' }],
    ['another kind of file', { 'sketch.ino': '', 'run.sh': '' }],
    ['an option', { 'sketch.ino': '', '--config-file.h': '' }],
    ['no main file', { 'other.ino': '' }],
    ['nothing', {}],
    ['too much', { 'sketch.ino': 'x'.repeat(1024 * 1024 + 1) }],
    ['not text', { 'sketch.ino': 5 as unknown as string }],
  ])('refuses a sketch with %s, and starts nothing', async (_what, files) => {
    expect(failed(await b.tools.build(sketchOf(files), 'arduino:avr:uno')).reason).toBe('failed');
    expect((await b.calls()).filter((call) => call.args.includes('compile'))).toEqual([]);
    expect(await readdir(b.home)).toEqual(['data']);
  });

  it.each(['', 'uno', 'arduino:avr', '--fqbn', '-x:y:z', 'a:b:c d', 'a:b:c;id', 'a:b:c\n', 'a:b:c:$(id)', 'a'.repeat(300), 5, null, ['arduino:avr:uno']])('refuses the board %j', async (board) => {
    expect(failed(await b.tools.build(BLINK, board as string))).toMatchObject({ reason: 'failed', text: 'That is not the name of a board.' });
    expect((await b.calls()).filter((call) => call.args.includes('compile'))).toEqual([]);
  });
});

describe('stopping', () => {
  const started = async (): Promise<number[]> => {
    await expect.poll(() => b.pids().catch(() => [])).toHaveLength(2);
    return b.pids();
  };

  it.each([['', {}], [' that ignores a polite request', { stubborn: true }]])('ends arduino-cli%s and the programs it started', async (_what, more) => {
    await b.plan({ compile: { hang: true, ...more } });
    const build = b.tools.build(BLINK, 'arduino:avr:uno');
    const pids = await started();
    expect(pids.map(alive)).toEqual([true, true]);
    b.tools.stop();
    expect(await build).toMatchObject({ ok: false, reason: 'stopped' });
    await expect.poll(() => pids.map(alive), { timeout: 5000 }).toEqual([false, false]);
  });

  it('a new build ends the one that is running', async () => {
    await b.plan({ compile: { hang: true } });
    const first = b.tools.build(BLINK, 'arduino:avr:uno');
    const pids = await started();
    await b.plan({ compile: { out: await sample('ok') } });
    const second = b.tools.build(BLINK, 'arduino:avr:uno');
    expect(await first).toMatchObject({ ok: false, reason: 'stopped' });
    expect((await second).ok).toBe(true);
    expect(pids.map(alive)).toEqual([false, false]);
  });

  it('the program of an older build cannot be uploaded any more', async () => {
    await b.plan({ compile: { out: await sample('ok') } });
    const first = await b.tools.build(BLINK, 'arduino:avr:uno');
    if (!first.ok) throw new Error('The build failed.');
    expect(b.tools.programFolder(first.program, 'arduino:avr:nano')).toBeUndefined();
    expect(b.tools.programFolder('made-up', 'arduino:avr:uno')).toBeUndefined();
    await b.plan({ compile: { out: await sample('fail'), code: 1 } });
    await b.tools.build(BLINK, 'arduino:avr:uno');
    expect(b.tools.programFolder(first.program, 'arduino:avr:uno')).toBeUndefined();
  });

  it('ends everything when Anu closes', async () => {
    await b.plan({ compile: { hang: true } });
    const build = b.tools.build(BLINK, 'arduino:avr:uno');
    const pids = await started();
    b.tools.close();
    expect(await build).toMatchObject({ ok: false, reason: 'stopped' });
    await expect.poll(() => pids.map(alive)).toEqual([false, false]);
  });
});

it('hides the longest known folder first', () => {
  const hide = hider(foldersOf('/home/asha/.config/Anu/code'));
  expect(hide('/home/asha/.config/Anu/code/build/sketch/sketch.ino:3:1: error')).toBe('sketch.ino:3:1: error');
  expect(hide('in /home/asha/.config/Anu/code/user/libraries/Servo/src/Servo.h')).toBe('in libraries/Servo/src/Servo.h');
  expect(hide('/home/asha/.config/Anu/code/data/packages/x')).toBe('packs/packages/x');
});

it('a stale program file from an earlier build is not given out', async () => {
  const one = await bench();
  try {
    await one.plan({ compile: { out: await sample('ok'), hex: ':old\n' } });
    expect(await one.tools.build(BLINK, 'arduino:avr:uno')).toMatchObject({ ok: true, hex: ':old\n' });
    // The next build is for a board whose tools make no HEX file.
    await one.plan({ compile: { out: await sample('ok') } });
    expect(await one.tools.build(BLINK, 'esp32:esp32:esp32')).toMatchObject({ ok: true, hex: null });
    await writeFile(join(one.home, 'data', 'plan.json'), '{}');
  } finally {
    await one.close();
  }
});
