import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { CodeEvent } from '@anu/contract';
import { findCli, Tools, type DebugSource, type Fetch } from '../src/index.ts';

export const FAKE = join(import.meta.dirname, 'fake-cli.mjs');

export interface Call {
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly files?: readonly string[];
}

export interface Bench {
  readonly home: string;
  readonly tools: Tools;
  readonly events: CodeEvent[];
  /** What the fake arduino-cli answers, by command: `compile`, `core search`, `lib list`… */
  plan(plan: Record<string, unknown>): Promise<void>;
  calls(): Promise<Call[]>;
  /** The two processes of a hanging command: the fake itself and the program it started. */
  pids(): Promise<number[]>;
  close(): Promise<void>;
}

/** `cli: 'own'` looks only for the copy Anu fetched itself. The real arduino-cli of this computer is never found by a test that uses the fake. */
export async function bench(options: { cli?: string | null; fetch?: Fetch } = {}): Promise<Bench> {
  const home = await mkdtemp(join(tmpdir(), 'anu-build-'));
  const data = join(home, 'data');
  await mkdir(data, { recursive: true });
  const events: CodeEvent[] = [];
  const tools = new Tools({
    home,
    tell: (event) => events.push(event),
    find: async (folders) => (options.cli === 'own' ? findCli(folders, { PATH: '' }) : options.cli === null ? undefined : (options.cli ?? FAKE)),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  return {
    home,
    tools,
    events,
    plan: (plan) => writeFile(join(data, 'plan.json'), JSON.stringify(plan)),
    calls: async () => (await readFile(join(data, 'calls.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line) as Call),
    pids: async () => (await readFile(join(data, 'pids'), 'utf8')).split(' ').map(Number),
    async close() {
      tools.close();
      await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
}

export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export const sketchOf = (files: Record<string, string>): Map<string, string> => new Map(Object.entries(files));

/** The sketch of the debug tests, and the program file the real arduino-cli built from it for debugging (see build.ts there). */
export const DEBUG_SAMPLE = join(import.meta.dirname, 'samples', 'debug');
const DEBUG_FILES = ['sketch.ino', 'more.ino', 'helper.h', 'helper.cpp'];
export const debugSketch = async (): Promise<Map<string, string>> => new Map(await Promise.all(DEBUG_FILES.map(async (name): Promise<[string, string]> => [name, await readFile(join(DEBUG_SAMPLE, name), 'utf8')])));
/** The files the compiler saw, in the folder build.ts built them in. The first line of two of them was Anu's. */
export const DEBUG_SOURCE: DebugSource = {
  nameOf: (path) => (dirname(path).endsWith('/anu-debug-sample/build/sketch') && DEBUG_FILES.includes(basename(path)) ? basename(path) : null),
  shifted: new Set(['sketch.ino', 'helper.cpp']),
};
export const BLINK = sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' });
