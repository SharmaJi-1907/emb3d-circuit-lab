// The simulator as the window sees it: messages in, frames out. Runs in a web worker or in a process of its own.
import { MAX_WAITING, METER_VALUES, pinOffsets, SIM_PROTOCOL, type BoardProgram, type Frame, type FromSim, type Netlist, type PartId, type ScopeSetup, type SourceLine, type ToSim } from '@anu/contract';
import { setWallClock, type ProgramWatch } from '../vendor/bredbord/index.js';
import { Bench } from './bench.ts';
import { Assets, type ReadAsset } from './boards/assets.ts';
import { BoardPrograms } from './boards/programs.ts';
import { Debugger } from './debug.ts';
import { supports } from './devices.ts';
import { Scope } from './scope.ts';
import { SerialLimit } from './serial-limit.ts';
import { backlight, shownBy, soundsOf, turnedBy } from './shown.ts';
import { Warnings } from './warnings.ts';

export { supports } from './devices.ts';

const FRAME_MS = 1000 / 60;
/** How long it may work before it reads its messages again, and how much of that is kept for the scope. */
const [WORK_MS, SCOPE_MS] = [11, 3];
/** After a long pause of the whole computer it doesn't try to catch up on more than this. */
const MOST_BEHIND_MS = 100;
/** How often in a frame it takes readings for heat. */
const READINGS = 4;
/** The rate is averaged over about this long. */
const RATE_MS = 500;
/** Slower than the first share of the speed asked for this long counts as too slow, until it's back over the second. */
const [SLOW, FAST, SLOW_MS] = [0.9, 0.97, 1000];
/** A program runs slower at first, while the computer is still translating it. For this long that is not called too slow. */
const WARM_UP_MS = 5000;
const MOST_SPEED = 1000;
/** A pause of a program must find it within this long, or the program is not running at all. With the circuit standing, it is run on by so many seconds at most to find it. */
const [PAUSE_MS, PAUSE_REACH] = [500, 0.002];

// A real-time clock with a cell in it has kept the right time.
setWallClock(() => new Date());

export type Send = (message: FromSim, transfer: ArrayBufferLike[]) => void;

class Session {
  private bench: Bench | null = null;
  private netlist: Netlist | null = null;
  private readonly scope = new Scope();
  private readonly warnings = new Warnings();
  private running = false;
  private speed = 1;
  /** Buttons held down: parts, and `part:button` for a part that has more than one. */
  private readonly pressed = new Set<string>();
  /** What each board runs. It stays when the circuit changes. */
  private readonly programs: BoardPrograms;
  private readonly serial = new SerialLimit();
  /** The programs that were built for debugging, what the engine is given to stop them with, and the lines they stop at. */
  private readonly debuggers = new Map<PartId, Debugger>();
  private readonly watches = new Map<PartId, ProgramWatch>();
  private readonly stops = new Map<PartId, readonly SourceLine[]>();
  /** The board whose program stands at a line, as the window was told. The circuit stands with it. */
  private halted: PartId | null = null;
  /** A pause of this board's program was asked for and has not come yet. */
  private pausing: { readonly part: PartId; readonly until: number } | null = null;
  /** Buttons pressed since the circuit last ran on, and those of them that were let go before it could notice. */
  private readonly fresh = new Set<string>();
  private readonly released = new Set<string>();
  /** How far each part that turns had turned when it last had power. */
  private readonly turned = new Map<PartId, number>();
  private seq = 0;
  private acked = 0;
  /** A frame is due as soon as the window has drawn one. */
  private owed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;
  private rate = 0;
  private slow = false;
  private slowSince = NaN;
  /** Before this moment a program is still warming up. */
  private warmAt = 0;
  private readonly send: Send;

  constructor(send: Send, readAsset: ReadAsset | null) {
    this.send = send;
    this.programs = new BoardPrograms(new Assets(readAsset), {
      send: (message) => send(message, []),
      typeOf: (part) => this.netlist?.parts.find((p) => p.id === part)?.type,
      ready: (part) => this.change(() => this.started(part)),
    });
    send({ type: 'ready', protocol: SIM_PROTOCOL }, []);
  }

  receive(message: ToSim): void {
    switch (message.type) {
      case 'load':
        this.netlist = message.netlist;
        for (const button of this.pressed) if (!message.netlist.parts.some(({ id }) => button === id || button.startsWith(`${id}:`))) this.pressed.delete(button);
        return this.change(() => {
          this.programs.look();
          this.build(this.bench);
          // A board that was taken out of the circuit has lost where its program was.
          for (const [part, debug] of this.debuggers) {
            if (message.netlist.parts.some((p) => p.id === part)) continue;
            debug.restart();
            if (this.halted === part) this.letGo();
          }
        });
      case 'reset':
        return this.change(() => {
          for (const debug of this.debuggers.values()) debug.restart();
          this.build(null);
          this.programs.again();
          this.serial.forget();
          this.letGo();
        });
      case 'run':
        // The circuit and a stopped program only go on together.
        if (this.halted !== null) return this.guard(() => this.debug(this.halted!, 'go'));
        if (!this.running) this.start();
        return;
      case 'pause':
        this.stop();
        return this.change(() => {});
      case 'speed':
        if (Number.isFinite(message.value) && message.value > 0) this.speed = Math.min(MOST_SPEED, message.value);
        this.rate = this.running ? this.speed : 0;
        this.slowSince = NaN;
        this.slow = false;
        return;
      case 'press':
        return this.change(() => this.press(message.key === undefined ? message.part : `${message.part}:${message.key}`, message.down));
      case 'program':
        return this.change(() => {
          if ('program' in message) this.program(message.part, message.program);
          else this.program(message.part, message.hex === null ? null : { kind: 'hex', hex: message.hex, ...(message.debug ? { debug: message.debug } : {}) });
        });
      case 'stops':
        this.stops.set(message.part, message.lines);
        this.debuggers.get(message.part)?.setStops(message.lines);
        return;
      case 'debug':
        return this.change(() => this.debug(message.part, message.act));
      case 'serial-in':
        return this.guard(() => this.bench?.type(message.part, message.text));
      case 'scope':
        return this.change(() => this.look(message.setup));
      case 'ack':
        this.acked = Math.max(this.acked, Math.min(this.seq, message.seq));
        if (this.owed) this.change(() => {});
    }
  }

  /** Does something and shows it. While running, the next frame does that. */
  private change(what: () => void): void {
    this.guard(() => {
      what();
      if (this.running) return;
      this.tell();
      this.show();
    });
  }

  /** Whatever goes wrong inside ends this circuit, not the simulator. */
  private guard(what: () => void): void {
    try {
      what();
    } catch (error) {
      this.bench = null;
      this.send({ type: 'failed', rev: this.netlist?.rev ?? 0, text: `This circuit can't be simulated: ${error instanceof Error ? error.message : String(error)}` }, []);
    }
  }

  private build(before: Bench | null): void {
    if (!this.netlist) return;
    if (!before) {
      this.scope.clear();
      this.warnings.clear();
      this.turned.clear();
      this.last = performance.now();
    }
    this.bench = null;
    this.bench = new Bench(this.netlist, this.pressed, before, this.programs.loaded, this.watches);
    this.warnings.load(this.bench, performance.now());
    this.watch();
  }

  private press(button: string, down: boolean): void {
    if (down) {
      this.pressed.add(button);
      this.released.delete(button);
      if (this.running) this.fresh.add(button);
    } else if (this.fresh.has(button)) return void this.released.add(button);
    else this.pressed.delete(button);
    this.bench?.press(this.pressed);
  }

  /** Puts a program on a board and starts it, or takes it off. One that has to be loaded first starts later. */
  private program(part: PartId, program: BoardProgram | null): void {
    let debug: Debugger | null = null;
    try {
      if (program?.kind === 'hex' && program.debug && this.programs.canDebug(part)) debug = new Debugger(program.debug, this.stops.get(part));
    } catch (error) {
      return this.programs.failed(part, error);
    }
    if (!this.programs.set(part, program)) return;
    this.serial.forget(part);
    this.follow(part, debug);
    if (this.programs.waits(part)) return;
    this.started(program ? part : null);
  }

  /** The program of a board has changed. `part` starts from the beginning. */
  private started(part: PartId | null): void {
    this.bench?.program(this.programs.loaded, part);
    this.warmUp();
  }

  /** A debugger for the program of a board, or none any more. Whatever it had stopped is gone with the old program. */
  private follow(part: PartId, debug: Debugger | null): void {
    if (debug) {
      this.debuggers.set(part, debug);
      this.watches.set(part, debug.watch);
    } else {
      this.debuggers.delete(part);
      this.watches.delete(part);
    }
    this.bench?.follow(part);
    if (this.halted === part) this.letGo();
    if (this.pausing?.part === part) this.pausing = null;
  }

  /** Goes on, takes a step or pauses, for a program that was built for debugging. */
  private debug(part: PartId, act: Extract<ToSim, { type: 'debug' }>['act']): void {
    const debug = this.debuggers.get(part);
    const { bench } = this;
    if (!debug || !bench || !debug.act(act)) return;
    if (act !== 'pause') {
      bench.rouse(part);
      this.letGo();
      if (!this.running) this.start();
    } else if (this.running) this.pausing = { part, until: performance.now() + PAUSE_MS };
    else {
      // The circuit stands. It runs on by a hair, to where the program can be read.
      bench.advance(PAUSE_REACH, performance.now() + WORK_MS);
      if (!this.halt()) this.cannotPause(part);
    }
  }

  /** Stops the circuit where a debugger has stopped a program, and tells the window. True if it did. */
  private halt(): boolean {
    const part = this.bench?.held ?? null;
    const stop = part === null ? null : (this.debuggers.get(part)?.stop() ?? null);
    if (part === null || !stop) return false;
    this.pausing = null;
    this.stop();
    this.bench!.still();
    this.halted = part;
    this.send({ type: 'stopped', part, at: stop }, [stop.memory.buffer]);
    return true;
  }

  /** The program that stood at a line no longer does. */
  private letGo(): void {
    if (this.halted === null) return;
    this.send({ type: 'stopped', part: this.halted, at: null }, []);
    this.halted = null;
  }

  /** The program does not run (no power, or held in reset), so there is no place to stop it at. */
  private cannotPause(part: PartId): void {
    this.pausing = null;
    this.debuggers.get(part)?.giveUp();
    this.send({ type: 'stopped', part, at: null }, []);
  }

  /** Passes on what the programs of the boards have printed. */
  private tell(): void {
    const now = performance.now();
    const said = this.bench?.said() ?? [];
    for (const { part, text } of said) this.serial.add(part, text, now);
    for (const { part, text } of this.serial.take(now, !this.running)) this.send({ type: 'serial-out', part, text }, []);
    // Everything is looked through for the end of a program and its mistake, also what is left out.
    for (const { part, text } of said) this.programs.printed(part, text);
  }

  private look(setup: ScopeSetup): void {
    this.scope.set(setup);
    this.watch();
  }

  /** The scope only looks when there is something to see and time for it: see `forward`. */
  private watch(): void {
    this.bench?.watch(this.scope.nets, null);
  }

  private start(): void {
    this.running = true;
    this.last = performance.now();
    this.warmUp();
    this.rate = this.speed;
    this.slowSince = NaN;
    this.slow = false;
    this.timer = setTimeout(this.tick, 0);
  }

  private warmUp(): void {
    if (this.programs.loaded.size) this.warmAt = performance.now() + WARM_UP_MS;
  }

  private stop(): void {
    this.running = false;
    this.rate = 0;
    this.slow = false;
    this.fresh.clear();
    for (const part of this.released) this.pressed.delete(part);
    if (this.released.size) this.bench?.press(this.pressed);
    this.released.clear();
    if (this.timer !== null) clearTimeout(this.timer);
  }

  private readonly tick = (): void => {
    const now = performance.now();
    const passed = now - this.last;
    this.last = now;
    this.guard(() => {
      if (!this.bench) return;
      // Time stands still while a board gets its program, as if its power were only switched on afterwards.
      if (this.programs.loading) return this.show();
      const before = this.bench.time;
      this.forward(this.bench, (Math.min(passed, MOST_BEHIND_MS) / 1000) * this.speed, now + WORK_MS);
      // A program that stops at a line stops the circuit: how fast it ran until then says nothing.
      if (!this.halt()) {
        if (this.pausing && now >= this.pausing.until) this.cannotPause(this.pausing.part);
        this.keepRate(this.bench.time - before, passed, now);
      }
      this.fresh.clear();
      for (const part of this.released) this.pressed.delete(part);
      if (this.released.size) this.bench.press(this.pressed);
      this.released.clear();
      this.tell();
      this.show();
    });
    if (this.running) this.timer = setTimeout(this.tick, Math.max(1, FRAME_MS - (performance.now() - now)));
  };

  /** Runs the circuit on, first without the scope, then the last bit of it with it. */
  private forward(bench: Bench, seconds: number, deadline: number): void {
    const seen = this.scope.wanted(seconds);
    if (seen < seconds) this.run(bench, seconds - seen, deadline);
    if (!seen || bench.held !== null) return;
    bench.watch(this.scope.nets, (from, to, curves) => this.scope.take(from, to, seen, curves));
    this.run(bench, seen, seen < seconds ? Math.max(deadline, performance.now() + SCOPE_MS) : deadline);
    this.watch();
  }

  /** At uneven steps, so that readings don't keep step with the circuit's own rhythm. */
  private run(bench: Bench, seconds: number, deadline: number): void {
    const until = bench.time + seconds;
    for (let i = READINGS; i > 0 && performance.now() < deadline && bench.held === null; i--) {
      const left = until - bench.time;
      bench.advance(i === 1 ? left : (left / i) * (0.5 + Math.random()), deadline);
      this.warnings.measure();
    }
  }

  private keepRate(done: number, passed: number, now: number): void {
    if (!(passed > 0)) return;
    this.rate += (1 - Math.exp(-passed / RATE_MS)) * (done / (passed / 1000) - this.rate);
    const share = this.rate / this.speed;
    if (this.slow ? share >= FAST : share < SLOW && now >= this.warmAt) {
      if (Number.isNaN(this.slowSince)) this.slowSince = now;
      if (now - this.slowSince >= SLOW_MS) [this.slow, this.slowSince] = [!this.slow, NaN];
    } else this.slowSince = NaN;
  }

  /** Sends a frame, or remembers to when the window is behind. */
  private show(): void {
    const { bench } = this;
    this.owed = this.seq - this.acked >= MAX_WAITING;
    if (this.owed || !bench) return;
    const { netlist } = bench;
    const now = performance.now();
    const result = bench.finish();
    this.programs.check(result.mcus);
    const warnings = this.warnings.list(result, this.slow, this.running, now);
    bench.read();
    bench.readJoined();
    const amps = Float32Array.from(bench.amps);
    const meters = bench.readMeters();
    const offsets = pinOffsets(netlist);
    netlist.parts.forEach((p, i) => {
      if (supports(p.type)) return;
      amps.fill(NaN, offsets.get(p.id), offsets.get(p.id)! + p.nets.length);
      meters.fill(NaN, METER_VALUES * i, METER_VALUES * (i + 1));
    });
    const lights = bench.lights();
    const shown = shownBy(netlist.parts, result);
    const frame: Frame = {
      type: 'frame',
      seq: ++this.seq,
      rev: netlist.rev,
      running: this.running,
      time: bench.time,
      rate: this.rate,
      volts: Float32Array.from({ length: netlist.netCount }, (_, n) => bench.volts(n)),
      amps,
      meters,
      glow: Float32Array.from(netlist.parts, (p, i) => lights.get(i) ?? result.leds.get(p.id)?.brightness ?? backlight(p, result) ?? (result.mcus.get(p.id)?.led ? 1 : 0)),
      shown,
      turned: turnedBy(netlist.parts, result, this.turned),
      sounds: soundsOf(netlist.parts, result, bench.time),
      warnings,
      scope: this.scope.trace(bench.time, now),
    };
    this.send(frame, [frame.volts, frame.amps, frame.meters, frame.glow, ...shown.map((s) => s.dots), ...(frame.scope?.channels ?? [])].map((a) => a.buffer));
  }
}

/**
 * Starts a simulator that answers with `send`. Give what it returns every message for it. `readAsset` reads the files
 * of packages/sim/assets by name: without it, boards that need them say so.
 */
export function serve(send: Send, readAsset: ReadAsset | null = null): (message: ToSim) => void {
  const session = new Session(send, readAsset);
  return (message) => session.receive(message);
}
