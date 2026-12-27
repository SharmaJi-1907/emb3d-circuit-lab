// The code lab without a browser: what a board prints, the plotter's numbers, the stand-in for the build tools,
// building and uploading step by step, the words for the results, and the colours of the editor.
import { readFileSync } from 'node:fs';
import type { BuildIssue, BuildResult, CodeEvent, Finding } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserCode, issuesOf, pretendOf, readPretend, type BrowserCode } from '../src/browser-code.ts';
import { ARDUINO_WORDS } from '../src/code/arduino-words.ts';
import { boardChoices, boardParts, buildIdOf } from '../src/code/boards.ts';
import { Builder } from '../src/code/builder.ts';
import { plainWords, verdict, whereOf } from '../src/code/results.ts';
import { MOST_LETTERS, MOST_LINES, MOST_POINTS, numbersOf, Plot, roundRange, SerialLog, ticks } from '../src/logic/serial.ts';
import { LANGUAGES, starterProgram, whyNot } from '@anu/document';
import { fileOrder, starterFor } from '../src/logic/sketch.ts';
import { sizeText } from '../src/logic/values.ts';
import { add, newEditor } from './helpers.ts';

describe('what a board prints', () => {
  it('is kept as lines, whatever the line ends are and however it arrives in pieces', () => {
    const lines: string[] = [];
    const log = new SerialLog((line) => lines.push(line));
    log.add('one\r');
    log.add('\ntwo\nthr');
    log.add('ee\rfour');
    expect(log.text).toBe('one\ntwo\nthree\nfour');
    expect(lines).toEqual(['one', 'two', 'three']);
    expect(log.count).toBe(4);
    log.add('\n');
    expect(log.count).toBe(4);
    expect(lines).toEqual(['one', 'two', 'three', 'four']);
    // An empty line is a line.
    log.add('\n\n');
    expect(log.text).toBe('one\ntwo\nthree\nfour\n\n\n');
  });

  it('never grows without end: old lines are dropped and counted, and an endless line is cut', () => {
    const log = new SerialLog();
    for (let i = 0; i < MOST_LINES + 500; i++) log.add(`line ${i}\n`);
    expect(log.count).toBe(MOST_LINES - 1);
    expect(log.dropped).toBe(501);
    expect(log.text.startsWith('line 501\n')).toBe(true);
    const endless = new SerialLog();
    for (let i = 0; i < 50; i++) endless.add('x'.repeat(100));
    expect(endless.text.length).toBe(MOST_LETTERS + 1);
    expect(endless.text.endsWith('…')).toBe(true);
    endless.add('\nnext');
    expect(endless.text.endsWith('…\nnext')).toBe(true);
  });

  it('says that it changed, and starts again after Clear', () => {
    const log = new SerialLog();
    const before = log.version;
    log.add('');
    expect(log.version).toBe(before);
    log.add('a\nb');
    expect(log.version).toBeGreaterThan(before);
    log.clear();
    expect([log.text, log.count, log.dropped]).toEqual(['', 0, 0]);
  });
});

describe('the plotter', () => {
  it('reads lines of numbers, with or without names, and nothing else', () => {
    expect(numbersOf('512')).toEqual({ names: [null], values: [512] });
    expect(numbersOf(' 1.5, -2.5\t3e2 ')).toEqual({ names: [null, null, null], values: [1.5, -2.5, 300] });
    expect(numbersOf('temp:21.5 hum:40')).toEqual({ names: ['temp', 'hum'], values: [21.5, 40] });
    expect(numbersOf('1;2;3;4')?.values).toEqual([1, 2, 3, 4]);
    for (const line of ['', 'Hello', 'value = 5', '1 2 3 4 5', '12abc', 'NaN', '0x1F']) expect(numbersOf(line), line).toBeNull();
  });

  it('keeps the last points only, with a gap where a line had fewer numbers', () => {
    const plot = new Plot();
    expect(plot.range).toBeNull();
    plot.add('a:1 b:10');
    plot.add('2');
    plot.add('not a number');
    plot.add('3 30');
    expect(plot.series).toBe(2);
    expect(plot.points(0)).toEqual([1, 2, 3]);
    expect(plot.points(1)).toEqual([10, NaN, 30]);
    expect(plot.names).toEqual(['a', 'b']);
    expect(plot.last).toEqual([3, 30]);
    for (let i = 0; i < MOST_POINTS + 50; i++) plot.add(String(i));
    expect(plot.points(0)).toHaveLength(MOST_POINTS);
    expect(plot.points(0)[0]).toBe(50);
    plot.clear();
    expect([plot.series, plot.range]).toEqual([0, null]);
  });

  it('has a scale of round numbers', () => {
    expect(roundRange(13, 987)).toEqual([0, 1000]);
    expect(roundRange(0.12, 0.19)).toEqual([0.12, 0.19]);
    expect(roundRange(5, 5)).toEqual([5, 6]);
    expect(roundRange(-3, 3)).toEqual([-3, 3]);
    expect(ticks(100, 1000, 4)).toEqual([250, 500, 750, 1000]);
    expect(ticks(0, 1000, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(ticks(0, 1000, 1)).toEqual([0, 1000]);
    expect(ticks(0.12, 0.19, 4)).toEqual([0.12, 0.14, 0.16, 0.18]);
    expect(ticks(-3, 3, 4)).toEqual([-2, 0, 2]);
    expect(ticks(5, 5, 4)).toEqual([5]);
  });
});

describe('the code files', () => {
  it('start with a sketch that blinks and that the stand-in finds nothing wrong with', () => {
    for (const { id, main } of LANGUAGES.filter((l) => l.id !== 'python' && whyNot(l.id, 'arduino:avr:uno') === undefined)) {
      const code = { [main]: starterProgram(id, 'arduino:avr:uno') };
      expect(issuesOf(code), id).toEqual([]);
      expect(pretendOf(code), id).toMatchObject({ light: true, wait: 500, prints: [], listens: false });
    }
  });

  it('are shown with the main file first, then by name as people sort names', () => {
    const sketch = new Map([['pins10.h', ''], ['b.cpp', ''], ['sketch.ino', ''], ['pins2.h', '']]);
    expect(fileOrder(sketch)).toEqual(['sketch.ino', 'b.cpp', 'pins2.h', 'pins10.h']);
    expect(starterFor('pins.h')).toContain('#pragma once');
    expect(starterFor('motor.cpp')).toBe('');
  });

  it('complete names that Arduino really has, each with words about it', () => {
    const names = ARDUINO_WORDS.map(([name]) => name);
    for (const name of ['pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite', 'delay', 'millis', 'Serial.begin', 'Serial.println', 'HIGH', 'LOW', 'INPUT_PULLUP', 'LED_BUILTIN', 'A0']) expect(names).toContain(name);
    expect(new Set(names).size).toBe(names.length);
    expect(ARDUINO_WORDS.every(([, about]) => about.length > 3)).toBe(true);
  });
});

describe('the stand-in for the build tools', () => {
  const sketch = (text: string): Record<string, string> => ({ 'sketch.ino': text });
  const OK = 'void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println("Hi");\n  delay(250);\n}\n';

  it('finds a missing semicolon on the line where a compiler would report it', () => {
    const [issue, ...more] = issuesOf(sketch('void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {\n}\n'));
    expect(more).toEqual([]);
    expect(issue).toMatchObject({ level: 'error', file: 'sketch.ino', line: 3, text: "expected ';' before '}'" });
    expect(issue!.hint).toContain('semicolon');
  });

  it('finds a missing bracket, a missing setup or loop, and a #warning, and is not fooled by comments or text', () => {
    expect(issuesOf(sketch('void setup() {\nvoid loop() {}\n')).map((i) => i.text)).toEqual(["expected '}' at end of input"]);
    expect(issuesOf(sketch('void setup() {}\n')).map((i) => [i.file, i.text])).toEqual([[null, "undefined reference to `loop'"]]);
    expect(issuesOf(sketch(`#warning old pins\n${OK}`))).toEqual([{ level: 'warning', file: 'sketch.ino', line: 1, column: 2, text: '#warning old pins' }]);
    expect(issuesOf(sketch(`// no semicolon here\n/* nor here {\n */\n${OK}  // } and not here\n`))).toEqual([]);
    expect(issuesOf(sketch('void setup() {\n  Serial.print("{ not a bracket");\n}\nvoid loop() {}\n'))).toEqual([]);
    expect(issuesOf({ 'sketch.ino': OK, 'pins.h': '#pragma once\nconst int LED = 13;\n' })).toEqual([]);
  });

  it('writes down what a sketch does, for the stand-in simulator to act out', () => {
    expect(pretendOf(sketch(OK))).toEqual({ light: false, wait: 250, prints: ['Hi\r\n'], every: 250, listens: false });
    const more = pretendOf(sketch('void loop() {\n  digitalWrite(13, HIGH);\n  Serial.print(analogRead(A0));\n  Serial.read();\n  // delay(9000);\n}'));
    expect(more).toEqual({ light: true, wait: 0, prints: ['%n'], every: 50, listens: true });
    expect(readPretend(`pretend:${JSON.stringify(more)}`)).toEqual(more);
    expect(readPretend(':100000000C945C000C946E000C946E000C946E00CA')).toBeNull();
    expect(readPretend('pretend:{')).toBeNull();
  });

  describe('as the window uses it', () => {
    let code: BrowserCode;
    let heard: CodeEvent[];
    beforeEach(() => {
      vi.useFakeTimers();
      code = browserCode();
      heard = [];
      code.listen((event) => heard.push(event));
    });
    afterEach(() => void vi.useRealTimers());
    /** Lets the stand-in's own time pass until the work is done. */
    const done = async <T>(work: Promise<T>): Promise<T> => {
      let result: { value: T } | undefined;
      void work.then((value) => (result = { value }));
      for (let i = 0; i < 200 && !result; i++) await vi.advanceTimersByTimeAsync(50);
      return result!.value;
    };

    it('builds a good sketch, with progress, the memory it takes and a program for the virtual board', async () => {
      const result = await done(code.build(sketch(OK), 'arduino:avr:uno'));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(readPretend(result.hex!)).toMatchObject({ prints: ['Hi\r\n'] });
      expect(result.flash.of).toBe(32256);
      expect(result.memory).toEqual({ used: 9 + 3 + 175, of: 2048 });
      expect(heard.filter((e) => e.type === 'progress').map((e) => e.share)).toEqual([0, 0.5, 1]);
      // A board that has no virtual chip gets a program for the real board only.
      const leonardo = await done(code.build(sketch(OK), 'arduino:avr:leonardo'));
      expect(leonardo.ok && leonardo.hex).toBeNull();
    });

    it('uses a real program for a sketch it knows by heart', async () => {
      const known = browserCode((files, board) => (board === 'arduino:avr:uno' && files['sketch.ino'] === OK ? ':00000001FF' : null));
      const result = await done(known.build(sketch(OK), 'arduino:avr:uno'));
      expect(result.ok && result.hex).toBe(':00000001FF');
      const other = await done(known.build(sketch(`${OK}\n`), 'arduino:avr:uno'));
      expect(other.ok && other.hex?.startsWith('pretend:')).toBe(true);
    });

    it('says why nothing was built: mistakes, no tools, no pack, stopped', async () => {
      const broken = await done(code.build(sketch('void setup() {}\n'), 'arduino:avr:uno'));
      expect(broken).toMatchObject({ ok: false, reason: 'errors' });
      expect(!broken.ok && broken.text).toContain("error: undefined reference to `loop'");
      expect(await done(code.build(sketch(OK), 'esp32:esp32:esp32'))).toMatchObject({ ok: false, reason: 'no-pack' });
      const building = code.build(sketch(OK), 'arduino:avr:uno');
      await code.stop();
      expect(await done(building)).toMatchObject({ ok: false, reason: 'stopped' });
      code.pretend({ tools: false });
      expect(await code.tools()).toBeNull();
      expect(await done(code.build(sketch(OK), 'arduino:avr:uno'))).toMatchObject({ ok: false, reason: 'no-tools' });
      expect(await done(code.getTools())).toEqual({ ok: true });
      expect(await code.tools()).not.toBeNull();
    });

    it('installs and removes packs and libraries, shows sizes first, and refuses clearly when offline', async () => {
      const packs = await code.packs();
      expect(packs.find((p) => p.id === 'arduino:avr')?.installed).toBe('1.8.8');
      expect(packs.find((p) => p.id === 'esp32:esp32')).toMatchObject({ installed: null, download: 1729 * 1024 * 1024 });
      code.pretend({ online: false });
      const refused = await done(code.installPack('esp32:esp32'));
      expect(refused.ok).toBe(false);
      expect(!refused.ok && refused.text).toContain('not connected to the internet');
      code.pretend({ online: true });
      expect(await done(code.installPack('esp32:esp32'))).toEqual({ ok: true });
      expect((await code.packs()).find((p) => p.id === 'esp32:esp32')?.installed).toBe('3.3.12');
      expect(await done(code.build(sketch(OK), 'esp32:esp32:esp32'))).toMatchObject({ ok: true, hex: null });
      await code.removePack('esp32:esp32');
      expect((await code.packs()).find((p) => p.id === 'esp32:esp32')?.installed).toBeNull();

      expect(await code.libraries('')).toEqual([]);
      expect((await code.libraries('SERVO motor')).map((l) => l.name)).toEqual(['Servo']);
      await done(code.installLibrary('Servo'));
      expect((await code.libraries('')).map((l) => [l.name, l.installed])).toEqual([['Servo', '1.2.2']]);
      await code.removeLibrary('Servo');
      expect(await code.libraries('')).toEqual([]);
    });

    it('uploads only what was built last, to a port that is there, and tells what is wrong otherwise', async () => {
      const built = await done(code.build(sketch(OK), 'arduino:avr:uno'));
      if (!built.ok) throw new Error('not built');
      expect(await done(code.upload(built.program, 'arduino:avr:uno', 'COM3'))).toMatchObject({ ok: false, findings: [{ check: 'cable', state: 'problem' }] });
      code.pretend({ ports: [{ id: 'COM3', name: 'Arduino Uno on COM3', board: 'arduino:avr:uno' }] });
      expect(heard.at(-1)).toMatchObject({ type: 'ports' });
      expect(await done(code.upload('build-0', 'arduino:avr:uno', 'COM3'))).toMatchObject({ ok: false });
      expect(await done(code.upload(built.program, 'arduino:avr:uno', 'COM3'))).toEqual({ ok: true });
      expect((await code.examine('COM3', 'arduino:avr:uno')).map((f) => f.state)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
      expect(await code.examine(null, 'arduino:avr:uno')).toMatchObject([{ check: 'cable', state: 'problem' }]);

      // The serial port of the real board: what it prints, and an answer to what is sent.
      heard.length = 0;
      expect(await code.openSerial('COM9', 9600)).toMatchObject({ ok: false });
      expect(await code.openSerial('COM3', 115200)).toEqual({ ok: true });
      await vi.advanceTimersByTimeAsync(900);
      await code.writeSerial('ping\n');
      const said = (): string => heard.flatMap((e) => (e.type === 'serial' ? [e.text] : [])).join('');
      expect(said()).toBe('Real board at 115200 baud\r\ncount 1\r\ncount 2\r\nYou sent: ping\n');
      await code.closeSerial();
      await vi.advanceTimersByTimeAsync(2000);
      expect(said()).not.toContain('count 3');
    });
  });
});

describe('building and uploading, step by step', () => {
  const good: BuildResult = { ok: true, program: 'p1', hex: 'pretend:{}', issues: [], flash: { used: 1, of: 2 }, memory: { used: 1, of: 2 } };
  const HEALTHY: Finding[] = [{ check: 'cable', state: 'ok', text: 'Fine.' }];
  let source: { sketch: Record<string, string>; board: string };
  let calls: string[];
  let answers: { build: BuildResult | Error; upload: Awaited<ReturnType<BrowserCode['upload']>>; tools: Awaited<ReturnType<BrowserCode['getTools']>> };
  let finish: (() => void) | null;
  let builder: Builder;
  let changes: number;

  beforeEach(() => {
    source = { sketch: { 'sketch.ino': 'a' }, board: 'arduino:avr:uno' };
    calls = [];
    answers = { build: good, upload: { ok: true }, tools: { ok: true } };
    finish = null;
    const code = {
      ...browserCode(),
      build: (sketch: Record<string, string>, board: string) => {
        calls.push(`build ${board} ${Object.keys(sketch).join()}`);
        return new Promise<BuildResult>((resolve, reject) => (finish = (): void => (answers.build instanceof Error ? reject(answers.build) : resolve(answers.build))));
      },
      stop: async () => void calls.push('stop'),
      upload: async (program: string, board: string, port: string) => (calls.push(`upload ${program} ${board} ${port}`), answers.upload),
      examine: async (port: string | null) => (calls.push(`examine ${port}`), HEALTHY),
      getTools: async () => (calls.push('getTools'), answers.tools),
    };
    builder = new Builder(code, () => source);
    changes = 0;
    builder.changed.on(() => changes++);
  });
  /** Lets the build that is running end. */
  const built = async (): Promise<void> => {
    for (let i = 0; i < 5 && !finish; i++) await Promise.resolve();
    finish!();
    finish = null;
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it('builds once however often Build is pressed, and knows when the code has changed since', async () => {
    expect([builder.work, builder.result, builder.fresh]).toEqual([null, null, false]);
    const [first, second] = [builder.build(), builder.build()];
    expect(first).toBe(second);
    expect(builder.work).toBe('build');
    builder.hear({ type: 'progress', text: 'Compiling…', share: 0.5 });
    expect(builder.progress).toEqual({ text: 'Compiling…', share: 0.5 });
    await built();
    expect(await first).toBe(good);
    expect(calls).toEqual(['build arduino:avr:uno sketch.ino']);
    expect([builder.work, builder.progress, builder.result, builder.fresh]).toEqual([null, null, good, true]);
    expect(changes).toBeGreaterThanOrEqual(3);
    source = { ...source, sketch: { 'sketch.ino': 'b' } };
    expect(builder.fresh).toBe(false);
    source = { ...source, sketch: { 'sketch.ino': 'a' } };
    expect(builder.fresh).toBe(true);
    source = { ...source, board: 'arduino:avr:nano' };
    expect(builder.fresh).toBe(false);
  });

  it('turns tools that break into a result with their words, and stops only a build', async () => {
    answers.build = new Error('arduino-cli stopped by itself');
    const building = builder.build();
    builder.stop();
    expect(calls).toContain('stop');
    await built();
    expect(await building).toEqual({ ok: false, reason: 'failed', issues: [], text: 'arduino-cli stopped by itself' });
  });

  it('uploads what is built, builds first when the code has changed, and sends nothing when the build fails', async () => {
    const first = builder.upload('COM3');
    await built();
    expect(await first).toBe(true);
    expect(calls).toEqual(['build arduino:avr:uno sketch.ino', 'upload p1 arduino:avr:uno COM3']);
    expect(builder.uploaded).toEqual({ port: 'COM3', outcome: { ok: true } });
    expect(builder.findings).toBeNull();
    // Nothing changed: no second build.
    expect(await builder.upload('COM3')).toBe(true);
    expect(calls.filter((c) => c.startsWith('build'))).toHaveLength(1);

    source = { ...source, sketch: { 'sketch.ino': 'broken' } };
    answers.build = { ok: false, reason: 'errors', issues: [], text: '' };
    const second = builder.upload('COM3');
    await built();
    expect(await second).toBe(false);
    expect(calls.filter((c) => c.startsWith('upload'))).toHaveLength(2);
    expect(builder.uploaded).toBeNull();
  });

  it('after an upload that failed, lists what the tools found, or asks the connection doctor', async () => {
    const findings: Finding[] = [{ check: 'permission', state: 'problem', text: 'No right to use the port.' }];
    answers.upload = { ok: false, text: 'Not sent.', findings };
    const first = builder.upload('COM3');
    await built();
    expect(await first).toBe(false);
    expect(builder.findings).toBe(findings);
    expect(calls).not.toContain('examine COM3');
    answers.upload = { ok: false, text: 'Not sent.' };
    expect(await builder.upload('COM3')).toBe(false);
    expect(calls).toContain('examine COM3');
    expect(builder.findings).toBe(HEALTHY);
    await builder.examine(null);
    expect(calls.at(-1)).toBe('examine null');
  });

  it('fetches the tools and keeps the reason when that fails', async () => {
    answers.tools = { ok: false, text: 'No internet.' };
    expect(await builder.getTools()).toBe(false);
    expect(builder.toolsTrouble).toBe('No internet.');
    answers.tools = { ok: true };
    expect(await builder.getTools()).toBe(true);
    expect(builder.toolsTrouble).toBeNull();
  });

  it('forgets everything with another project, also a build that ends afterwards', async () => {
    const building = builder.build();
    builder.forget();
    await built();
    await building;
    expect([builder.result, builder.fresh, builder.work]).toEqual([null, false, null]);
  });
});

describe('the words for a result', () => {
  const issue = (level: BuildIssue['level'], more: Partial<BuildIssue> = {}): BuildIssue => ({ level, file: 'sketch.ino', line: 4, column: 1, text: 'x', ...more });
  const failed = (reason: Extract<BuildResult, { ok: false }>['reason'], issues: BuildIssue[] = []): BuildResult => ({ ok: false, reason, issues, text: 'why' });
  const good = (issues: BuildIssue[] = []): BuildResult => ({ ok: true, program: 'p', hex: null, issues, flash: { used: 1, of: 2 }, memory: { used: 1, of: 2 } });

  it('is one clear line, with a look that is never the only sign', () => {
    expect(verdict(null, false).slice(0, 2)).toEqual(['idle', 'Not built yet']);
    expect(verdict(good(), true).slice(0, 2)).toEqual(['good', 'Built. No problems found']);
    expect(verdict(good([issue('warning'), issue('warning')]), true).slice(0, 2)).toEqual(['warn', 'Built, with 2 warnings']);
    expect(verdict(good(), false).slice(0, 2)).toEqual(['warn', 'The code has changed']);
    expect(verdict(failed('errors', [issue('error'), issue('warning')]), true).slice(0, 2)).toEqual(['bad', '1 mistake to fix']);
    expect(verdict(failed('errors', [issue('error'), issue('error')]), true)[1]).toBe('2 mistakes to fix');
    expect(verdict(failed('no-tools'), true)).toEqual(['warn', 'The build tools are missing', 'why']);
    expect(verdict(failed('no-pack'), true)[1]).toBe('A board pack is missing');
    expect(verdict(failed('stopped'), true).slice(0, 2)).toEqual(['idle', 'Stopped']);
    expect(verdict(failed('failed'), true).slice(0, 2)).toEqual(['bad', 'The build could not be done']);
  });

  it('says a problem in plain words, and where it is', () => {
    expect(plainWords(issue('error', { hint: 'Put a semicolon here.' }))).toBe('Put a semicolon here.');
    expect(plainWords(issue('error'))).toContain('cannot go on');
    expect(plainWords(issue('warning'))).toContain('not sure');
    expect(whereOf(issue('error'))).toBe('sketch.ino, line 4');
    expect(whereOf(issue('error', { line: 0 }))).toBe('sketch.ino');
    expect(whereOf(issue('error', { file: null }))).toBe('Not in your own files');
  });

  it('says a size as people do', () => {
    expect(sizeText(37 * 1024 * 1024)).toBe('37 MB');
    expect(sizeText(1.5 * 1024 ** 3)).toBe('1.5 GB');
    expect(sizeText(300 * 1024)).toBe('300 kB');
    expect(sizeText(10)).toBe('1 kB');
  });
});

describe('the boards to build for', () => {
  it('are the virtual boards first, then all others that are known, also before their pack is there, each once', () => {
    const packs = [
      { id: 'arduino:avr', name: 'AVR', installed: '1', newest: '1', download: 1, boards: [{ id: 'arduino:avr:uno', name: 'Arduino Uno' }, { id: 'arduino:avr:mega', name: 'Arduino Mega 2560' }] },
      { id: 'esp32:esp32', name: 'ESP32', installed: null, newest: '1', download: 1, boards: [{ id: 'esp32:esp32:esp32', name: 'ESP32 Dev Module' }] },
    ];
    const boards = PARTS.filter((p) => p.type === 'arduino-uno' || p.type === 'arduino-nano');
    expect(boardChoices(boards, packs)).toEqual([
      { id: 'arduino:avr:uno', name: 'Arduino Uno', part: 'arduino-uno' },
      { id: 'arduino:avr:nano', name: 'Arduino Nano', part: 'arduino-nano' },
      { id: 'arduino:avr:mega', name: 'Arduino Mega 2560' },
      { id: 'esp32:esp32:esp32', name: 'ESP32 Dev Module' },
    ]);
  });

  it('are found in a circuit', () => {
    const editor = newEditor();
    add(editor, 'resistor', 0, 0);
    const nano = add(editor, 'arduino-nano', 20, 0);
    const uno = add(editor, 'arduino-uno', 40, 0);
    expect(boardParts(editor.circuit).map((p) => p.id)).toEqual([nano, uno]);
    expect(boardParts(editor.circuit).map(buildIdOf)).toEqual(['arduino:avr:nano', 'arduino:avr:uno']);
  });
});

describe('the colours of the editor', () => {
  const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
  const blockOf = (start: string): Map<string, string> => {
    const from = css.indexOf(start);
    const block = css.slice(from, css.indexOf('}', from));
    return new Map([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]));
  };
  const dark = blockOf(':root {');
  const themes = { dark, light: new Map([...dark, ...blockOf(":root[data-theme='light'] {")]) };
  const light = (hex: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const INKS = ['--text', '--code-keyword', '--code-type', '--code-function', '--code-number', '--code-string', '--code-comment', '--code-macro'];

  it.each(Object.entries(themes))('in the %s theme every kind of word reads clearly: on the page, on the line of the cursor and when picked', (_, tokens) => {
    for (const behind of ['--paper', '--code-line', '--code-pick']) {
      for (const ink of INKS) {
        const [a, b] = [tokens.get(ink), tokens.get(behind)];
        expect(a && b, `${ink} and ${behind} are colours`).toBeTruthy();
        expect(contrast(a!, b!), `${ink} on ${behind}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
