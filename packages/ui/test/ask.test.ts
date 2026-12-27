// The Ask screen without a page: what it hands to `@anu/search`, and that the answers fit the real window.
import { readdirSync, readFileSync } from 'node:fs';
import { BOARDS } from '@anu/boards';
import type { Frame, FromSim, Netlist, SimLink, ToSim, Warning } from '@anu/contract';
import { Meter, METER_VALUES, pinOffsets } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { ask, GUIDE_COMMANDS, starters, type Answer } from '@anu/search';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../src/app/commands.ts';
import type { Editor } from '../src/app/editor.ts';
import { EXAMPLES } from '../src/app/examples.ts';
import { Live } from '../src/app/live.ts';
import { spoken } from '../src/ask/ask-screen.ts';
import { commandsFor, examplesFor, EXAMPLE_COMMAND, knownNow, liveNow, type AskData } from '../src/ask/known.ts';
import { add, newEditor, pin, wire } from './helpers.ts';

const frames: (() => void)[] = [];
const nextFrame = (): void => frames.splice(0).forEach((f) => f());
vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));

class Link implements SimLink {
  sent: ToSim[] = [];
  on!: Parameters<SimLink['listen']>[0];
  send(message: ToSim): void {
    this.sent.push(message);
  }
  listen(on: Parameters<SimLink['listen']>[0]): void {
    this.on = on;
  }
  get netlist(): Netlist {
    return this.sent.flatMap((m) => (m.type === 'load' ? [m.netlist] : [])).at(-1)!;
  }
}

// A 9 V battery, 470 Ω and an LED with 1.8 V across it. The current is plain arithmetic, not taken from any simulator.
const AMPS = (9 - 1.8) / 470;

let editor: Editor;
let link: Link;
let live: Live;
let ids: { v1: string; r1: string; led: string; gnd: string };
let data: AskData;
const hear = (m: FromSim): void => link.on.message(m);
const command = (id: string, more: Partial<Command> = {}): Command => ({ id, name: id, group: 'Edit', run: () => {}, ...more });

/** A frame for the circuit that was sent last, with the values a real simulator would give for it. */
function frameFor(n: Netlist, seq: number, warnings: readonly Warning[] = []): Frame {
  const nets = (id: string): readonly number[] => n.parts.find((p) => p.id === id)!.nets;
  const volts = new Float32Array(n.netCount).fill(NaN);
  volts[nets(ids.v1)[0]!] = 9;
  volts[nets(ids.led)[0]!] = 1.8;
  volts[nets(ids.gnd)[0]!] = 0;
  const amps = new Float32Array(n.parts.reduce((sum, p) => sum + p.nets.length, 0)).fill(NaN);
  const meters = new Float32Array(n.parts.length * METER_VALUES).fill(NaN);
  const offsets = pinOffsets(n);
  const put = (id: string, into: readonly number[], across: number, through: number): void => {
    into.forEach((a, i) => (amps[offsets.get(id)! + i] = a));
    const at = n.parts.findIndex((p) => p.id === id) * METER_VALUES;
    meters[at + Meter.meanVolts] = across;
    meters[at + Meter.rmsVolts] = Math.abs(across);
    meters[at + Meter.meanAmps] = through;
    meters[at + Meter.rmsAmps] = Math.abs(through);
    meters[at + Meter.meanWatts] = across * through;
  };
  put(ids.v1, [-AMPS, AMPS], 9, -AMPS);
  put(ids.r1, [AMPS, -AMPS], 7.2, AMPS);
  put(ids.led, [AMPS, -AMPS], 1.8, AMPS);
  return { type: 'frame', seq, rev: n.rev, running: true, time: 0.25, rate: 1, volts, amps, meters, glow: new Float32Array(n.parts.length), shown: [], turned: [], warnings, scope: null };
}

const powerOn = (warnings: readonly Warning[] = []): void => {
  live.setPower(true);
  hear(frameFor(link.netlist, 1, warnings));
  nextFrame();
};
const number = (a: Answer, id: string): number | undefined => a.values.find((v) => v.id === id)?.number;
const asks = (question: string): Answer => ask(question, knownNow(data));

beforeEach(() => {
  nextFrame();
  editor = newEditor();
  ids = {
    v1: add(editor, 'battery', 0, 0, { props: { volts: 9 } }),
    r1: add(editor, 'resistor', 6, -4, { props: { ohms: 470 } }),
    led: add(editor, 'led', 12, 0),
    gnd: add(editor, 'ground', 0, 6),
  };
  wire(editor, pin(ids.v1, 'plus'), pin(ids.r1, '1'));
  wire(editor, pin(ids.r1, '2'), pin(ids.led, 'a'));
  wire(editor, pin(ids.led, 'k'), pin(ids.v1, 'minus'));
  wire(editor, pin(ids.v1, 'minus'), pin(ids.gnd, 'gnd'));
  link = new Link();
  live = new Live(link, editor);
  link.on.up();
  data = { editor, live, commands: { list: [command('power', { name: 'Power on or off', keys: ['P'], screen: 'circuit' })] }, parts: PARTS, boards: BOARDS, examples: EXAMPLES };
});

describe('what the Ask screen knows', () => {
  it('has no live values while the power is off, and says so', () => {
    expect(liveNow(editor, live)).toBeNull();
    const a = asks('what is the current through R1');
    expect(a.status).toBe('cannot');
    expect(a.text).toContain('Switch the power on');
    // What the circuit is made of is known without power.
    expect(number(asks('what is R1'), 'ohms')).toBe(470);
    expect(asks('what is R1 connected to').text).toContain('LED1');
  });

  it('answers with the values that are on the screen', () => {
    powerOn();
    const current = asks('what is the current through R1');
    expect(current.status).toBe('answer');
    expect(number(current, 'amps')).toBeCloseTo(AMPS, 6);
    expect(current.actions).toContainEqual(expect.objectContaining({ do: 'show', parts: [ids.r1] }));
    expect(number(asks('voltage across LED1'), 'volts')).toBeCloseTo(1.8, 6);
    expect(number(asks('power in R1'), 'watts')).toBeCloseTo(7.2 * AMPS, 6);
    expect(number(asks('current through the resistor'), 'amps')).toBeCloseTo(AMPS, 6);
  });

  it('never gives a part the value of another one after the circuit changed', () => {
    powerOn();
    // A new resistor: the simulator has not answered for it yet, and the net numbers have moved.
    const r2 = add(editor, 'resistor', 20, 0);
    expect(editor.circuit.parts.get(r2)!.label).toBe('R2');
    const fresh = asks('what is the current through R2');
    expect(fresh.status).toBe('cannot');
    expect(fresh.values).toEqual([]);
    expect(number(asks('what is the current through R1'), 'amps')).toBeCloseTo(AMPS, 6);
    expect(number(asks('voltage across LED1'), 'volts')).toBeCloseTo(1.8, 6);
  });

  it('names the parts of a warning, and drops a warning about a part that is gone', () => {
    const text = 'An LED is the wrong way round, so it stays dark. Turn it so that its anode (A) is on the plus side.';
    powerOn([
      { code: 'led-backwards', level: 'warn', text, parts: [ids.led] },
      { code: 'not-connected', level: 'info', text: 'A part has a pin that is joined to nothing.', parts: ['gone'] },
    ]);
    const a = asks('what is wrong with my circuit');
    expect(a.status).toBe('answer');
    expect(a.text).toContain('LED1');
    expect(a.text).toContain('wrong way round');
    expect(a.values).toHaveLength(1);
    expect(a.actions).toContainEqual(expect.objectContaining({ do: 'show', parts: [ids.led] }));
    expect(a.sources.length).toBeGreaterThan(0);
  });

  it('asks for a build until the Code screen has one, then explains what it found', () => {
    expect(asks('what does the compiler error mean').status).toBe('cannot');
    data = { ...data, issues: () => [{ level: 'error', file: 'sketch.ino', line: 3, column: 1, text: "expected ';' before '}' token", hint: 'A semicolon ; is missing at the end of line 2.' }] };
    const a = asks('what does the compiler error mean');
    expect(a.status).toBe('answer');
    expect(a.text).toContain('semicolon');
    data = { ...data, issues: () => null };
    expect(asks('what does the compiler error mean').status).toBe('cannot');
  });

  it('gives the commands with their keys, and the examples apart from them', () => {
    const list = [command('wire', { name: 'Draw a wire', keys: ['W'], words: ['connect'], screen: 'circuit' }), command('theme', { name: 'Light or dark colours' }), command(`${EXAMPLE_COMMAND}led`, { name: 'Example: Light an LED' })];
    expect(commandsFor(list)).toEqual([
      { id: 'wire', name: 'Draw a wire', group: 'Edit', screen: 'circuit', keys: ['W'], words: ['connect'] },
      { id: 'theme', name: 'Light or dark colours', group: 'Edit' },
    ]);
    data = { ...data, commands: { list } };
    expect(asks('how do I draw a wire').steps.join(' ')).toContain('Draw a wire (W)');
    const examples = examplesFor(EXAMPLES);
    expect(examples.map((x) => x.id)).toEqual(EXAMPLES.map((x) => x.id));
    const types = new Set(PARTS.map((p) => p.type));
    for (const x of examples) for (const type of x.types) expect(types.has(type), `${x.id}: ${type}`).toBe(true);
    const open = asks('how do I open an example');
    expect(open.actions.filter((a) => a.do === 'example').map((a) => (a.do === 'example' ? a.id : ''))).toEqual(EXAMPLES.slice(0, 3).map((x) => x.id));
  });

  it('says an answer aloud in one short piece', () => {
    expect(spoken(asks('what is the capital of india'))).toMatch(/^No data\. I don't have data on this\./);
    expect(spoken(asks('10k and 10k in parallel'))).toBe('Answer. 10 kΩ and 10 kΩ in parallel are 5 kΩ together.');
  });
});

describe('the answers and the real window', () => {
  const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
  const sources = (folder: string): string => readdirSync(new URL(folder, import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => read(`${folder}/${f}`)).join('\n');

  it('names only commands that the window has', () => {
    const code = [read('../src/index.ts'), sources('../src/circuit'), sources('../src/code'), sources('../src/bench')].join('\n');
    for (const id of GUIDE_COMMANDS) expect(code.includes(`id: '${id}'`), id).toBe(true);
  });

  it('offers only questions that the real parts and boards can answer', () => {
    const known = knownNow(data);
    const list = starters(known);
    expect(list.length).toBeGreaterThanOrEqual(10);
    for (const question of list) expect(ask(question, known).status, question).not.toBe('unknown');
    for (const board of BOARDS) expect(ask(`pins of the ${board.name.split(' (')[0]}`, known).status, board.name).toBe('answer');
    for (const part of PARTS) expect(ask(`What is the ${part.name}?`, known).topic, part.name).toMatch(/part|board/);
  });

  it('is styled with the design tokens only, and with no class that nothing uses', () => {
    const css = read('../src/styles/ask.css');
    const screen = read('../src/ask/ask-screen.ts');
    expect(css.match(/#[0-9a-f]{3,8}\b|\brgb\(|\bhsl\(/gi) ?? []).toEqual([]);
    const styled = new Set([...css.matchAll(/\.(ask[a-z-]*)/g)].map((m) => m[1]!));
    const used = new Set([...screen.matchAll(/\b(ask(?:-[a-z]+)*)\b/g)].map((m) => m[1]!));
    for (const name of styled) expect(used.has(name), `.${name} is styled but not used`).toBe(true);
    expect(read('../src/ask/ask-screen.ts') + read('../src/ask/known.ts')).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|fetch\(|XMLHttpRequest|WebSocket|eval\(|new Function/);
  });
});
