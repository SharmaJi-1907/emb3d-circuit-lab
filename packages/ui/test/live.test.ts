import type { Frame, FromSim, Netlist, SimLink, ToSim } from '@anu/contract';
import { METER_VALUES } from '@anu/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Live } from '../src/app/live.ts';
import type { Editor } from '../src/app/editor.ts';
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
  get loads(): Netlist[] {
    return this.sent.flatMap((m) => (m.type === 'load' ? [m.netlist] : []));
  }
  take(): ToSim['type'][] {
    return this.sent.splice(0).map((m) => m.type);
  }
}

const frame = (n: Netlist, seq: number, volts: number): Frame => ({
  type: 'frame', seq, rev: n.rev, running: true, time: seq, rate: 1,
  volts: new Float32Array(n.netCount).fill(volts), amps: new Float32Array(20), meters: new Float32Array(n.parts.length * METER_VALUES), glow: new Float32Array(n.parts.length), shown: [], turned: [], warnings: [], scope: null,
});

let editor: Editor;
let link: Link;
let live: Live;
let r1: string;
let r2: string;
const hear = (m: FromSim): void => link.on.message(m);

beforeEach(() => {
  nextFrame();
  editor = newEditor();
  r1 = add(editor, 'resistor', 0, 0);
  r2 = add(editor, 'resistor', 10, 0);
  link = new Link();
  live = new Live(link, editor);
  link.on.up();
});

describe('the simulator link', () => {
  it('sends nothing while the power is off, and the whole circuit when it goes on', () => {
    editor.run('Move', { do: 'move', ids: [r1], by: { x: 1, y: 0 } });
    expect(link.sent).toEqual([]);
    live.setPower(true);
    expect(link.take()).toEqual(['load', 'scope', 'speed', 'reset', 'run']);
    live.setPower(false);
    expect(link.take()).toEqual(['pause']);
  });

  it('shows the newest frame only, and says that every frame was dealt with after drawing', () => {
    live.setPower(true);
    const [n] = link.loads as [Netlist];
    link.take();
    const seen: number[] = [];
    live.changed.on(() => seen.push(live.volts(pin(r1, '1'))));
    hear(frame(n, 1, 1));
    hear(frame(n, 2, 2));
    expect(link.sent).toEqual([]);
    nextFrame();
    expect(seen).toEqual([2]);
    expect(link.sent).toEqual([{ type: 'ack', seq: 1 }, { type: 'ack', seq: 2 }]);
  });

  it('ignores a frame about an older circuit, but still answers it', () => {
    live.setPower(true);
    const [old] = link.loads as [Netlist];
    hear(frame(old, 1, 1));
    nextFrame();
    wire(editor, pin(r1, '2'), pin(r2, '1'));
    expect(link.loads.length).toBe(2);
    hear(frame(old, 2, 99));
    nextFrame();
    expect(live.volts(pin(r1, '1'))).toBe(1);
    expect(link.sent.at(-1)).toEqual({ type: 'ack', seq: 2 });
    hear(frame(link.loads[1]!, 3, 5));
    nextFrame();
    expect(live.volts(pin(r1, '1'))).toBe(5);
  });

  it('does not bother the simulator when a part only moves', () => {
    live.setPower(true);
    hear(frame(link.loads[0]!, 1, 1));
    link.take();
    editor.run('Move', { do: 'move', ids: [r1], by: { x: 1, y: 0 } });
    expect(link.take()).toEqual([]);
  });

  it('waits for an answer before sending the next circuit, so a dragged slider keeps showing values', () => {
    live.setPower(true);
    hear(frame(link.loads[0]!, 1, 1));
    for (const value of [100, 200, 300, 400]) editor.run('Slide', { do: 'set-prop', part: r1, key: 'ohms', value }, 'slide');
    expect(link.loads.length).toBe(2);
    hear(frame(link.loads[1]!, 2, 1));
    expect(link.loads.length).toBe(3);
    expect(link.loads[2]!.parts[0]!.props.ohms).toBe(400);
  });

  it('says why there are no values, and goes on after a restart', () => {
    live.setPower(true);
    hear({ type: 'failed', rev: link.loads[0]!.rev, text: 'Two batteries fight.' });
    expect(live.trouble).toBe('Two batteries fight.');
    link.on.down('The simulator stopped.');
    expect(live.trouble).toBe('The simulator stopped.');
    link.take();
    link.on.up();
    expect(link.take()).toEqual(['load', 'scope', 'speed', 'reset', 'run']);
    expect(live.trouble).toBeNull();
  });

  it('tells the scope which net a clip is on, again after the net numbers change', () => {
    editor.setProbe(2, pin(r2, '2'));
    live.setPower(true);
    const net = (): unknown => (link.sent.findLast((m) => m.type === 'scope') as Extract<ToSim, { type: 'scope' }>).setup.nets;
    expect(net()).toEqual([null, 3]);
    hear(frame(link.loads[0]!, 1, 1));
    wire(editor, pin(r1, '2'), pin(r2, '1'));
    expect(net()).toEqual([null, 2]);
    hear(frame(link.loads[1]!, 2, 1));
    editor.setProbe(2, null);
    expect(net()).toEqual([null, null]);
  });
});

describe('a board and its program', () => {
  let uno: string;
  const programs = (): unknown[] => link.sent.filter((m) => m.type === 'program');
  beforeEach(() => {
    uno = add(editor, 'arduino-uno', 30, 0);
  });

  it('gets its program when the power comes on, after the circuit and before the start', () => {
    live.setProgram(uno, ':hex', 'Blink');
    // Without power the simulator does not know the board yet.
    expect(link.sent).toEqual([]);
    expect(live.programOn(uno)).toBe('Blink');
    expect(live.loaded).toBe(`${uno}:Blink`);
    live.setPower(true);
    expect(link.take()).toEqual(['load', 'scope', 'program', 'speed', 'reset', 'run']);
    // With the power on it goes over at once.
    live.setProgram(uno, ':other', 'Fade');
    expect(link.sent).toEqual([{ type: 'program', part: uno, hex: ':other' }]);
  });

  it('gets it again from a simulator that had to start again', () => {
    live.setProgram(uno, ':hex', 'Blink');
    live.setPower(true);
    link.on.down('The simulator stopped.');
    link.take();
    link.on.up();
    expect(programs()).toEqual([{ type: 'program', part: uno, hex: ':hex' }]);
  });

  it('loses it when the board is deleted, when it is taken off, and with another project', () => {
    live.setProgram(uno, ':hex', 'Blink');
    live.setPower(true);
    link.take();
    editor.run('Delete', { do: 'delete', ids: [uno] });
    expect(live.programOn(uno)).toBeUndefined();
    expect(programs()).toEqual([{ type: 'program', part: uno, hex: null }]);
    editor.doc.undo();
    expect(live.programOn(uno)).toBeUndefined();

    live.setProgram(uno, ':hex', 'Blink');
    let told = 0;
    live.stateChanged.on(() => told++);
    live.setProgram(uno, null);
    expect(live.loaded).toBe('');
    expect(told).toBe(1);
    // Nothing to take off: nothing is said.
    live.setProgram(uno, null);
    expect(told).toBe(1);

    live.setProgram(uno, ':hex', 'Blink');
    editor.replace(newEditor().doc);
    expect(live.on).toBe(false);
    expect(live.loaded).toBe('');
  });

  it('is not disturbed by typing code: the circuit is not sent again', () => {
    live.setPower(true);
    hear(frame(link.loads[0]!, 1, 1));
    link.take();
    editor.run('Code', { do: 'add-file', name: 'sketch.ino', text: 'void setup() {}' });
    editor.run('Code', { do: 'set-file', name: 'sketch.ino', text: 'void setup() {}\nvoid loop() {}' });
    expect(link.take()).toEqual([]);
  });

  it('passes on what the program prints while the power is on, and what is typed for it', () => {
    const printed: string[] = [];
    live.printed.on(({ part, text }) => printed.push(`${part === uno ? 'uno' : part}: ${text}`));
    hear({ type: 'serial-out', part: uno, text: 'too early' });
    live.setProgram(uno, ':hex', 'Echo');
    live.type(uno, 'not yet');
    live.setPower(true);
    link.take();
    const starts = (): void => hear({ type: 'program-state', part: uno, state: 'loading' });
    starts();
    hear({ type: 'serial-out', part: uno, text: 'Hello\r\n' });
    expect(printed).toEqual(['uno: Hello\r\n']);
    // Another program: what is still on its way from the one before is not taken for its own.
    live.setProgram(uno, ':other', 'Echo');
    link.take();
    hear({ type: 'serial-out', part: uno, text: 'Hello again\r\n' });
    starts();
    hear({ type: 'serial-out', part: uno, text: 'other\r\n' });
    expect(printed).toEqual(['uno: Hello\r\n', 'uno: other\r\n']);
    live.type(uno, 'ping\n');
    // A board without a program hears nothing.
    live.type(r1, 'ping\n');
    expect(link.sent).toEqual([{ type: 'serial-in', part: uno, text: 'ping\n' }]);
  });

  it('says so when the program cannot start, and the board is then without one', () => {
    const failed: string[] = [];
    live.programFailed.on(({ text }) => failed.push(text));
    live.setProgram(uno, 'not a program', 'Broken');
    live.setPower(true);
    hear({ type: 'program-failed', part: uno, text: "The program can't be started: no HEX" });
    expect(failed).toEqual(["The program can't be started: no HEX"]);
    expect(live.programOn(uno)).toBeUndefined();
  });

  it('reads what a meter would show for a part, and knows nothing without a frame', () => {
    expect(live.meter(r2, 'rmsVolts')).toBeNaN();
    live.setPower(true);
    const [n] = link.loads as [Netlist];
    const now = frame(n, 1, 1);
    const at = n.parts.findIndex((p) => p.id === r2);
    now.meters.set([1.5, 2.5, 0.01, 0.02], at * METER_VALUES);
    hear(now);
    nextFrame();
    expect([live.meter(r2, 'meanVolts'), live.meter(r2, 'rmsVolts'), live.meter(r2, 'meanAmps'), live.meter(r2, 'rmsAmps')].map((v) => Number(v.toFixed(4)))).toEqual([1.5, 2.5, 0.01, 0.02]);
    expect(live.meter(r1, 'meanVolts')).toBe(0);
    expect(live.meter('nobody', 'meanVolts')).toBeNaN();
  });

  it('knows which buttons are held, and says so when one changes', () => {
    const button = add(editor, 'push-button', 0, 10);
    let told = 0;
    live.changed.on(() => told++);
    live.press(button, true);
    // Without power nothing can be pressed.
    expect([live.pressed, told]).toEqual(['', 0]);
    live.setPower(true);
    live.press(button, true);
    expect(live.pressed).toBe(button);
    expect(told).toBeGreaterThan(0);
    live.press(button, false);
    expect(live.pressed).toBe('');
  });
});
