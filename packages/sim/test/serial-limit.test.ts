// A program that prints without end must not flood the window.
import type { BoardProgram } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LEFT_OUT, MOST_AT_ONCE, SerialLimit } from '../src/serial-limit.ts';
import { Lab, readAsset } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('passes on at once what a program normally prints, also a long text in one go', () => {
  const serial = new SerialLimit();
  const long = 'x'.repeat(MOST_AT_ONCE);
  serial.add('A', long, 0);
  expect(serial.take(0, false)).toEqual([{ part: 'A', text: long }]);
  // The next word waits for its turn, and comes.
  serial.add('A', 'hello', 0);
  expect(serial.take(0, false)).toEqual([]);
  expect(serial.take(16, false)).toEqual([{ part: 'A', text: 'hello' }]);
  expect(serial.take(32, false)).toEqual([]);
});

it('keeps the newest whole lines of too much text, and says that some is missing', () => {
  const serial = new SerialLimit();
  for (let i = 0; i < 100; i++) serial.add('A', `line ${i} ${'x'.repeat(1000)}\n`, i);
  const [first, second, ...rest] = serial.take(100, false)[0]!.text.split('\n').slice(0, 3);
  expect([first, second]).toEqual(['', LEFT_OUT]);
  expect(rest[0]).toMatch(/^line \d+ x{1000}$/);
  serial.add('A', 'the last line\n', 100);
  expect(serial.take(100, true)).toEqual([{ part: 'A', text: 'the last line\n' }]);
});

it('drops what the program before said', () => {
  const serial = new SerialLimit();
  serial.add('A', 'old', 0);
  serial.add('B', 'other', 0);
  serial.forget('A');
  expect(serial.take(0, false)).toEqual([{ part: 'B', text: 'other' }]);
});

it('a Pico that prints without end sends a limited amount, and its mistake is still found', async () => {
  const lab = new Lab([['U', 'pico', defOf('pico')!.pins.map((p) => (p.role === 'ground' ? '0' : '-')).join(' ')]], readAsset);
  const text = "import time\nend = time.ticks_add(time.ticks_ms(), 500)\nwhile time.ticks_diff(end, time.ticks_ms()) > 0:\n    print('hello ' * 20)\nprint(nothing)\n";
  const program: BoardProgram = { kind: 'python', files: [{ name: 'main.py', text }] };
  lab.tell({ type: 'program', part: 'U', program });
  await vi.waitFor(() => expect(lab.heard.some((m) => m.type === 'program-state' && m.state === 'running')).toBe(true), { timeout: 60_000 });
  let seconds = 0;
  for (; seconds < 5 && !lab.heard.some((m) => m.type === 'program-error'); seconds += 0.1) lab.run(0.1);
  lab.run(0.2);
  const sent = lab.heard.flatMap((m) => (m.type === 'serial-out' ? [m.text] : []));
  expect(Math.max(...sent.map((s) => s.length))).toBeLessThanOrEqual(MOST_AT_ONCE + LEFT_OUT.length + 2);
  expect(sent.join('').length).toBeLessThan((seconds + 0.3) * 120_000 + MOST_AT_ONCE);
  expect(sent.join('')).toContain(LEFT_OUT);
  expect(sent.join('')).toContain("NameError: name 'nothing' isn't defined");
  expect(lab.heard.find((m) => m.type === 'program-error')).toMatchObject({ at: { file: 'main.py', line: 5 } });
}, 90_000);
