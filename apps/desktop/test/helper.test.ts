import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Helper, MAX_RESTARTS, MISSED_PINGS, PING_MS, TRY_AGAIN_MS, type Events } from '../src/helper.ts';

let processes: { on: Events; killed: boolean; answers: boolean }[];
let said: string[];
let helper: Helper;

beforeEach(() => {
  vi.useFakeTimers();
  processes = [];
  said = [];
  helper = new Helper({
    down: (text) => said.push(text),
    start(on) {
      const one = { on, killed: false, answers: true };
      processes.push(one);
      return { ping: () => one.answers && on.pong(), kill: () => void (one.killed = true) };
    },
  });
  helper.begin();
});
afterEach(() => {
  helper.stop();
  vi.useRealTimers();
});

it('leaves a healthy simulator alone', () => {
  vi.advanceTimersByTime(60 * PING_MS);
  expect(processes).toHaveLength(1);
  expect(said).toEqual([]);
});

it('starts a new one after a crash', () => {
  processes[0]!.on.exit();
  expect(processes).toHaveLength(2);
  expect(said).toHaveLength(1);
  processes[0]!.on.exit(); // a late message from the old one
  expect(processes).toHaveLength(2);
});

it('ends one that no longer answers', () => {
  processes[0]!.answers = false;
  vi.advanceTimersByTime((MISSED_PINGS + 1) * PING_MS);
  expect(processes.map((p) => p.killed)).toEqual([true, false]);
});

it('stops trying at once when it keeps crashing, and tries again later', () => {
  for (let i = 0; i <= MAX_RESTARTS; i++) processes.at(-1)!.on.exit();
  expect(processes).toHaveLength(MAX_RESTARTS + 1);
  expect(said.at(-1)).toContain('keeps stopping');
  vi.advanceTimersByTime(TRY_AGAIN_MS);
  expect(processes).toHaveLength(MAX_RESTARTS + 2);
  vi.advanceTimersByTime(60 * PING_MS);
  expect(processes).toHaveLength(MAX_RESTARTS + 2);
});

it('ends the simulator when Anu closes, and does not start another', () => {
  helper.stop();
  processes[0]!.on.exit();
  vi.advanceTimersByTime(60 * PING_MS);
  expect(processes).toHaveLength(1);
  expect(processes[0]!.killed).toBe(true);
});
