// A stand-in for the simulator, so the window can be tested on its own. It keeps to the contract and always gives the
// same answers, but it only knows batteries, signal generators, resistors, LEDs, switches, push buttons, meters,
// capacitors that charge in one second, and boards that act out what the stand-in compiler understood of a sketch.
import { MAX_WAITING, METER_VALUES, SIM_PROTOCOL, type Frame, type FromSim, type Netlist, type ScopeSetup, type ScopeTrace, type ToSim, type Warning } from '@anu/contract';
import { defOf } from '@anu/parts';
import { readPretend, type Pretend } from '../src/browser-code.ts';

const FRAME_MS = 33;
const SAMPLES = 500;
const LED_VOLTS = 2;
/** It pretends that it cannot go faster than this. */
const FASTEST = 4;

interface Solved {
  volts: Float32Array;
  amps: Float32Array;
  glow: Float32Array;
  warnings: Warning[];
}

type NetPart = Netlist['parts'][number];
/** A conductance between two nets, with a current source beside it. */
type Branch = readonly [a: number, b: number, g: number, source: number];

const isBoard = (p: NetPart): boolean => defOf(p.type)?.category === 'board';

/** The net of a board's pin, found by what is printed beside it. */
function pinNet(p: NetPart, name: RegExp): number | undefined {
  const at = defOf(p.type)?.pins.findIndex((pin) => name.test(pin.id)) ?? -1;
  return at < 0 ? undefined : p.nets[at];
}

/** A running program: when it started, and what it does. */
interface Running {
  readonly does: Pretend;
  readonly since: number;
  /** How many turns of loop() have been printed. */
  turns: number;
}

const lightOn = (run: Running | undefined, time: number): boolean => !!run?.does.light && (run.does.wait === 0 || Math.floor(((time - run.since) * 1000) / run.does.wait) % 2 === 0);

/** Parts as conductances with a current source beside them. A board gives 5 V, and its pin 13 follows its light. */
function solve(netlist: Netlist, time: number, pressed: ReadonlySet<string>, programs: ReadonlyMap<string, Running>): Solved {
  const { parts, netCount: n } = netlist;
  const grounded = new Set(parts.filter((p) => p.type === 'ground').map((p) => p.nets[0]!));
  const lit = new Set<string>();
  const branches = (p: NetPart): Branch[] => {
    const { volts = 0, ohms = 1, hz = 0, offset = 0 } = p.props as { volts?: number; ohms?: number; hz?: number; offset?: number };
    const [a, b] = p.nets;
    if (isBoard(p)) {
      const [ground, five, led] = [pinNet(p, /^gnd/i), pinNet(p, /^5v$/i), pinNet(p, /^d?13$/i)];
      if (ground === undefined) return [];
      return [...(five === undefined ? [] : [[five, ground, 1000, 5000] as const]), ...(led === undefined ? [] : [[led, ground, 0.04, lightOn(programs.get(p.id), time) ? 0.2 : 0] as const])];
    }
    if (a === undefined || b === undefined || a === b) return [];
    const two = (g: number, source = 0): Branch[] => [[a, b, g, source]];
    if (p.type === 'battery') return two(1000, volts * 1000);
    if (p.type === 'generator') return two(0.02, 0.02 * (offset + volts * Math.sin(2 * Math.PI * hz * time)));
    if (p.type === 'resistor') return two(1 / ohms);
    if (p.type === 'led') return lit.has(p.id) ? two(0.1, 0.1 * LED_VOLTS) : two(1e-9);
    if (p.type === 'switch') return two(p.props.closed ? 100 : 1e-12);
    if (p.type === 'push-button') return two(pressed.has(p.id) ? 100 : 1e-12);
    if (p.type === 'voltmeter') return two(1e-7);
    if (p.type === 'ammeter') return two(100);
    return two(1e-6 + Math.exp(-time) * 1e-3);
  };
  let volts = new Float64Array(n);
  for (let round = 0; round < 12; round++) {
    const m = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (let i = 0; i < n; i++) m[i]![i] = grounded.has(i) ? 1e9 : 1e-12;
    for (const [a, b, g, source] of parts.flatMap(branches)) {
      m[a]![a]! += g;
      m[b]![b]! += g;
      m[a]![b]! -= g;
      m[b]![a]! -= g;
      m[a]![n]! += source;
      m[b]![n]! -= source;
    }
    volts = eliminate(m, n);
    let changed = false;
    for (const p of parts) {
      if (p.type !== 'led') continue;
      const across = volts[p.nets[0]!]! - volts[p.nets[1]!]!;
      if (across > LED_VOLTS !== lit.has(p.id)) {
        changed = true;
        if (!lit.delete(p.id)) lit.add(p.id);
      }
    }
    if (!changed) break;
  }
  const amps: number[] = [];
  const glow: number[] = [];
  const warnings: Warning[] = [];
  for (const p of parts) {
    const into = new Map<number, number>();
    for (const [a, b, g, source] of branches(p)) {
      const flow = (volts[a]! - volts[b]!) * g - source;
      into.set(a, (into.get(a) ?? 0) + flow);
      into.set(b, (into.get(b) ?? 0) - flow);
    }
    const flow = p.nets.length === 1 ? NaN : (into.get(p.nets[0]!) ?? 0);
    amps.push(...p.nets.map((net, i) => (p.nets.length === 1 ? NaN : p.nets.indexOf(net) === i ? (into.get(net) ?? 0) : 0)));
    glow.push(p.type === 'led' && lit.has(p.id) ? Math.min(1, Math.sqrt(flow / 0.02)) : isBoard(p) && lightOn(programs.get(p.id), time) ? 1 : 0);
    if (p.type === 'led' && flow > 0.03) warnings.push({ code: 'led-too-much', level: 'danger', text: 'Too much current. A real one would burn out. Put a resistor in series.', parts: [p.id] });
  }
  if (!grounded.size && parts.length) warnings.push({ code: 'no-ground', level: 'info', text: 'There is no ground, so voltages have no zero to be measured from. Add a Ground part.', parts: [] });
  return { volts: Float32Array.from(volts), amps: Float32Array.from(amps), glow: Float32Array.from(glow), warnings };
}

function eliminate(m: Float64Array[], n: number): Float64Array<ArrayBuffer> {
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[best]![i]!)) best = r;
    [m[i], m[best]] = [m[best]!, m[i]!];
    const row = m[i]!;
    for (let r = 0; r < n; r++) {
      const other = m[r]!;
      const k = r === i ? 0 : other[i]! / row[i]!;
      if (k) for (let c = i; c <= n; c++) other[c]! -= k * row[c]!;
    }
  }
  return Float64Array.from(m, (row, i) => row[n]! / row[i]!);
}

export function serve(send: (message: FromSim, transfer: ArrayBufferLike[]) => void): (message: ToSim) => void {
  let netlist: Netlist | null = null;
  let scope: ScopeSetup | null = null;
  let running = false;
  let speed = 1;
  let time = 0;
  let seq = 0;
  let waiting = 0;
  const pressed = new Set<string>();
  const programs = new Map<string, Running>();

  /** What a multimeter shows: averages over one turn of the slowest wave, or the values now when nothing waves. */
  const meters = (list: Netlist, now: Solved): Float32Array => {
    const waves = list.parts.flatMap((p) => (p.type === 'generator' ? [Number(p.props.hz)] : []));
    const period = waves.length ? 1 / Math.min(...waves) : 0;
    const moments = period ? Array.from({ length: 16 }, (_, i) => solve(list, (i / 16) * period, pressed, programs)) : [now];
    const offsets: number[] = [];
    list.parts.reduce((at, p) => (offsets.push(at), at + p.nets.length), 0);
    const values = new Float32Array(list.parts.length * METER_VALUES);
    list.parts.forEach((p, i) => {
      const [a, b] = p.nets;
      const across = moments.map((m) => (a === undefined || b === undefined ? NaN : m.volts[a]! - m.volts[b]!));
      const through = moments.map((m) => m.amps[offsets[i]!]!);
      const mean = (all: number[]): number => all.reduce((sum, v) => sum + v, 0) / all.length;
      values.set([mean(across), Math.sqrt(mean(across.map((v) => v * v))), mean(through), Math.sqrt(mean(through.map((v) => v * v))), mean(across.map((v, k) => v * through[k]!))], i * METER_VALUES);
    });
    return values;
  };

  /** Prints what the programs have to say since the last look. */
  const print = (): void => {
    for (const [part, run] of programs) {
      const due = Math.floor(((time - run.since) * 1000) / run.does.every);
      let text = '';
      for (; run.turns < due && text.length < 4000; run.turns++) for (const line of run.does.prints) text += line.replace('%n', String(Math.round(512 + 400 * Math.sin(run.turns / 5))));
      if (text) send({ type: 'serial-out', part, text }, []);
    }
  };

  const frame = (): void => {
    if (!netlist || waiting >= MAX_WAITING) return;
    const now = solve(netlist, time, pressed, programs);
    const s = { ...now, meters: meters(netlist, now) };
    let trace: ScopeTrace | null = null;
    if (scope?.nets.some((net) => net !== null)) {
      const step = scope.window / SAMPLES;
      const channels = scope.nets.map((net) => new Float32Array(net === null ? 0 : SAMPLES).fill(net === null ? 0 : (s.volts[net] ?? NaN)));
      trace = { start: Math.max(0, time - scope.window), step, channels: channels as [Float32Array, Float32Array], triggered: false };
    }
    waiting++;
    const message: Frame = { type: 'frame', seq: ++seq, rev: netlist.rev, running, time, rate: running ? Math.min(speed, FASTEST) : 0, ...s, shown: [], turned: [], scope: trace };
    send(message, [s.volts.buffer, s.amps.buffer, s.glow.buffer, s.meters.buffer]);
  };
  setInterval(() => {
    if (!running) return;
    time += (FRAME_MS / 1000) * Math.min(speed, FASTEST);
    print();
    frame();
  }, FRAME_MS);
  send({ type: 'ready', protocol: SIM_PROTOCOL }, []);

  return (message) => {
    switch (message.type) {
      case 'load':
        netlist = message.netlist;
        frame();
        break;
      case 'run':
        running = true;
        break;
      case 'pause':
        running = false;
        break;
      case 'reset':
        time = 0;
        for (const [part, run] of programs) programs.set(part, { does: run.does, since: 0, turns: 0 });
        frame();
        break;
      case 'program': {
        const hex = 'hex' in message ? message.hex : message.program?.kind === 'hex' ? message.program.hex : message.program && '';
        const does = hex === null ? null : readPretend(hex);
        if (does) {
          programs.set(message.part, { does, since: time, turns: 0 });
          for (const state of ['loading', 'running'] as const) send({ type: 'program-state', part: message.part, state }, []);
        } else programs.delete(message.part);
        if (hex !== null && !does) send({ type: 'program-failed', part: message.part, text: "The program can't be started: it was not built for this board." }, []);
        break;
      }
      case 'serial-in': {
        if (programs.get(message.part)?.does.listens) send({ type: 'serial-out', part: message.part, text: `You typed: ${message.text}` }, []);
        break;
      }
      case 'speed':
        speed = message.value;
        break;
      case 'scope':
        scope = message.setup;
        break;
      case 'press':
        if (message.down) pressed.add(message.part);
        else pressed.delete(message.part);
        break;
      case 'ack':
        waiting = Math.max(0, waiting - 1);
        break;
    }
  };
}
