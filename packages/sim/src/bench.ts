// One circuit being simulated: the engine, plus what we work out ourselves (supplies, pin currents, voltages, meters).
import type { Netlist, PartId } from '@anu/contract';
import { GENERATOR_OHMS, Simulator, type ProgramWatch, type SimResult } from '../vendor/bredbord/index.js';
import { deviceOf, numberOf } from './devices.ts';
import { heldButton } from './devices-modules.ts';
import { Meters } from './meters.ts';
import { planOf, type Battery, type Plan } from './plan.ts';
import type { Loaded } from './program.ts';

/** How a supply is doing. */
export interface SupplyState {
  readonly id: PartId;
  readonly limited: boolean;
  /** So overloaded that there is hardly any voltage left. */
  readonly collapsed: boolean;
}

/** The current of a coil rises with nothing switching, so with one about supplies are looked at in between: at the soonest after this, seconds. */
const SOONEST = 10e-6;

/** Below this share of its voltage a limited supply counts as short-circuited. */
const COLLAPSED = 0.1;

/** The meters look at a wave this often in each of its cycles, and at anything else that moves at least every so many seconds. */
const LOOKS_A_CYCLE = 8;
const LOOK_EVERY = 0.0125;
/** The most looks the meters take in one go of `advance`. With more to see than that, they look at the end of it only. */
const MOST_LOOKS = 48;
/** Where the two looks are in a stretch of time, as shares of it (Gauss): right for anything that bends smoothly. */
const TWO_LOOKS = [0.5 - Math.sqrt(1 / 12), 0.5 + Math.sqrt(1 / 12)];
/** The light on a board is on while its pin is above this, volts. */
const LIGHT_VOLTS = 2.5;

/** A piece of metal that joins pins: which pins by their places in `amps`, and between which two points of the sum it is worked out. */
interface Link {
  readonly places: readonly number[];
  readonly from: number;
  readonly to: number;
}

export class Bench {
  readonly netlist: Netlist;
  plan!: Plan;
  /** Amps into every pin of every part, as in `Frame.amps`. Up to date after `read` and `readJoined`. */
  readonly amps: Float64Array;
  private raw = new Float64Array(0);
  /** What goes into the parts at each of the engine's nets, amps. */
  private readonly sums: Float64Array;
  /** What each battery gives, amps. */
  private gave = new Float64Array(0);
  private readonly limited = new Set<PartId>();
  private overloaded = false;
  private pressed: ReadonlySet<PartId>;
  private programs: ReadonlyMap<PartId, Loaded>;
  /** Who can stop the program of which board: a debugger. Mostly nobody. */
  private readonly watches: ReadonlyMap<PartId, ProgramWatch>;
  private readonly engine: Simulator;
  /** How fast the coils could make the current of a supply rise at the most, amps a second. */
  private readonly surge: number;
  /** Called for every stretch of time in which nothing switches. `voltsAt` works between its two ends. */
  onQuiet: ((from: number, to: number) => void) | null = null;
  private see: ((from: number, to: number) => void) | null = null;

  /** Where each part's pins begin in `amps`, and the netlist's net of every pin. */
  private readonly offsets: Int32Array;
  private readonly netOf: Int32Array;
  /** Pins joined by metal, in the order their currents can be worked out, and the places of all of them. */
  private readonly links: readonly Link[];
  private readonly metal: readonly (readonly number[])[];
  private readonly want: Float64Array;
  /** The engine's voltages on the nets of the netlist, for the meters. */
  private readonly inner: Float64Array;

  private meters: Meters;
  /** How often the meters look at the waves of the generators, seconds. Infinity: there are none. */
  private readonly fine: number;
  /** About how many looks a second of circuit time the meters took in the last go. */
  private dense = 0;
  /** Boards whose light is on a pin: the place of each in the parts, the nets of that pin and of its ground, and how long the light was on since the last frame. */
  private readonly lamps: { readonly index: number; readonly light: number; readonly ground: number; lit: number }[];
  private readonly boards: readonly PartId[];
  private watched = 0;

  /** Goes on from `before`: capacitors stay charged and the time stays. `programs` is what each board runs, and `watches` who can stop them. */
  constructor(netlist: Netlist, pressed: ReadonlySet<PartId>, before: Bench | null, programs: ReadonlyMap<PartId, Loaded> = new Map(), watches: ReadonlyMap<PartId, ProgramWatch> = new Map()) {
    this.netlist = netlist;
    this.engine = before?.engine ?? new Simulator();
    this.watches = watches;
    for (const [id, watch] of watches) this.engine.watch(id, watch);
    const { parts, netCount } = netlist;
    this.offsets = new Int32Array(parts.length);
    let pins = 0;
    parts.forEach((p, i) => {
      this.offsets[i] = pins;
      pins += p.nets.length;
    });
    this.netOf = Int32Array.from(parts.flatMap((p) => p.nets));
    this.amps = new Float64Array(pins);
    this.sums = new Float64Array(netCount);
    this.inner = new Float64Array(netCount);
    this.pressed = pressed;
    this.programs = programs;
    this.meters = new Meters(parts.length);
    const waves = parts.filter((p) => p.type === 'generator' && p.props.wave !== 'square' && numberOf(p, 'volts') > 0);
    this.fine = Math.min(Infinity, ...waves.map((p) => 1 / (LOOKS_A_CYCLE * Math.max(1e-6, numberOf(p, 'hz')))));
    this.boards = parts.filter((p) => deviceOf(p.type)?.board).map((p) => p.id);
    this.lamps = parts.flatMap((p, index) => {
      const board = deviceOf(p.type)?.board;
      if (!board || board.light === null) return [];
      const [light, ground] = [p.nets[board.light], p.nets[board.ground]];
      return light === undefined || ground === undefined ? [] : [{ index, light, ground, lit: 0 }];
    });
    this.engine.watcher = null;
    this.engine.between = (from, to) => {
      this.onQuiet?.(from, to);
      this.see?.(from, to);
    };
    this.rebuild();
    this.metal = this.plan.metal;
    this.links = this.inOrder(this.metal);
    this.want = new Float64Array(netCount + this.metal.length);
    const volts = this.plan.batteries.reduce((sum, b) => sum + b.volts, 0);
    this.surge = parts.reduce((sum, p) => sum + (p.type === 'inductor' ? volts / numberOf(p, 'henries') : 0), 0);
    this.engine.watcher = () => {
      if (this.plan.rails.length) this.overloaded ||= this.findOverload();
    };
  }

  get time(): number {
    return this.engine.time;
  }

  private rebuild(): void {
    // Each round moves at least one more supply to its limit, so this ends.
    do {
      this.plan = planOf(this.netlist, this.pressed, this.limited, this.programs);
      this.engine.update(this.plan.doc, this.buttons());
      this.raw = new Float64Array(this.plan.pinAt.length);
      this.gave = new Float64Array(this.plan.batteries.length);
    } while (this.findOverload());
    this.overloaded = false;
  }

  /** The buttons held down on modules, by the user or by a prop. */
  private buttons(): ReadonlySet<string> {
    const fixed = this.netlist.parts.flatMap((p) => heldButton(p) ?? []);
    return fixed.length ? new Set([...this.pressed, ...fixed]) : this.pressed;
  }

  /** Which buttons are held down now: parts, and `part:button` for a part that has more than one. */
  press(pressed: ReadonlySet<PartId>): void {
    this.pressed = pressed;
    this.rebuild();
  }

  /** What each board runs now. One in `again` starts from its beginning, even if its program is the same as before. */
  program(programs: ReadonlyMap<PartId, Loaded>, again: PartId | null): void {
    this.programs = programs;
    if (again !== null) this.engine.restart(again);
    this.rebuild();
  }

  /** A debugger starts or stops following the program of a board. The caller has changed `watches` already. */
  follow(id: PartId): void {
    this.engine.watch(id, this.watches.get(id) ?? null);
  }

  /** The board whose program a debugger has stopped, if there is one. The circuit does not run on while it is. */
  get held(): PartId | null {
    for (const [id, watch] of this.watches) if (watch.stopped) return id;
    return null;
  }

  /** A program that its debugger has let go runs on from now. */
  rouse(id: PartId): void {
    this.engine.rouse(id);
  }

  /** Text for the serial port of a board. */
  type(id: PartId, text: string): void {
    this.engine.type(id, text);
  }

  /** What the program of each board has printed since this was last asked. */
  said(): { part: PartId; text: string }[] {
    return this.boards.flatMap((part) => {
      const text = this.engine.takeSerial(part);
      return text ? [{ part, text }] : [];
    });
  }

  /** Marks fixed supplies that are asked for more than their limit. True if there are any. */
  private findOverload(): boolean {
    if (!this.plan.rails.length) return false;
    this.read();
    const over = this.plan.rails.filter(({ battery }) => this.gave[battery.index]! > battery.limit);
    for (const { battery } of over) this.limited.add(battery.id);
    return over.length > 0;
  }

  /** How long no coil can take a supply past its limit, seconds. */
  private safe(): number {
    if (!this.surge || !this.plan.rails.length) return Infinity;
    const spare = Math.min(...this.plan.rails.map(({ battery }) => battery.limit - this.gave[battery.index]!));
    return Math.max(SOONEST, spare / this.surge);
  }

  /** Runs on by `seconds`, or until `performance.now()` is `deadline`. */
  advance(seconds: number, deadline: number): void {
    const until = this.time + seconds;
    while (this.time < until && this.held === null) {
      this.go(Math.min(until - this.time, this.safe()), deadline);
      if (this.surge && this.findOverload()) this.overloaded = true;
      if (this.overloaded) this.rebuild();
      else if (performance.now() >= deadline) return;
    }
  }

  /** Runs the engine on by `seconds`, or until a supply is overloaded or the time is up, with the meters looking. */
  private go(seconds: number, deadline: number): void {
    const { engine, meters } = this;
    const budget = { deadline, stop: () => this.overloaded || this.held !== null };
    const until = engine.time + seconds;
    // With more to see than there is time to look at, the meters take the end of it.
    const looked = this.dense * seconds > MOST_LOOKS ? (0.9 * MOST_LOOKS) / this.dense : seconds;
    if (looked < seconds) {
      engine.advance(seconds - looked, budget);
      meters.gap(engine.time);
      if (this.overloaded || this.held !== null || performance.now() >= deadline) return;
    }
    const start = engine.time;
    let looks = 0;
    const rest = (): void => {
      if (engine.time > start) this.dense = looks / (engine.time - start);
    };
    while (engine.time < until) {
      const from = engine.time;
      const next = Math.min(engine.nextEventTime, until);
      if (next > from && !(engine.moving || this.fine < Infinity)) {
        // Nothing switches before `next`, and nothing moves: all the way it is as it is now.
        this.look(from, next, true);
        looks += 1;
      } else if (next > from) {
        // What moves smoothly on the way is looked at twice in each short piece of it.
        const every = Math.min(this.fine, LOOK_EVERY);
        const pieces = Math.max(1, Math.ceil((next - from) / every - 1e-9));
        const length = (next - from) / pieces;
        for (let i = 0; i < pieces; i++) {
          const [a, b] = [from + i * length, i === pieces - 1 ? next : from + (i + 1) * length];
          const middle = (a + b) / 2;
          for (let k = 0; k < 2; k++) {
            engine.advance(a + (b - a) * TWO_LOOKS[k]! - engine.time);
            this.look(k ? middle : a, k ? b : middle, false);
          }
          looks += 2;
          if (looks > MOST_LOOKS) break;
        }
      }
      if (looks > MOST_LOOKS && engine.time < until) {
        rest();
        engine.advance(until - engine.time, budget);
        meters.gap(engine.time);
        return;
      }
      engine.advance(Math.max(0, next - engine.time), { ...budget, maxEvents: 1 });
      if (this.overloaded || this.held !== null || performance.now() >= deadline) break;
    }
    rest();
  }

  /** The meters take what every part has now for the time from `from` to `to`. `flat`: nothing moves in that time. */
  private look(from: number, to: number, flat: boolean): void {
    const { netlist, amps, offsets, meters, time, plan, inner } = this;
    this.read();
    this.readJoined();
    this.engine.allVolts(inner);
    const volts = (net: number): number => (plan.adrift[net] ? NaN : inner[plan.nets[net]!]!);
    netlist.parts.forEach((p, i) => {
      const across = p.nets.length > 1 ? volts(p.nets[0]!) - volts(p.nets[1]!) : NaN;
      meters.add(i, from, to, time, across, amps[offsets[i]!]!, this.watts(i, volts), flat);
    });
    for (const lamp of this.lamps) if (volts(lamp.light) - volts(lamp.ground) > LIGHT_VOLTS) lamp.lit += to - from;
    this.watched += to - from;
  }

  /** What part `i` takes in through all of its pins, from `amps`. A pin with no current adds nothing, wherever its voltage is. */
  private watts(i: number, volts: (net: number) => number): number {
    const { nets } = this.netlist.parts[i]!;
    const first = this.offsets[i]!;
    let sum = 0;
    for (let pin = 0; pin < nets.length; pin++) {
      const amps = this.amps[first + pin]!;
      if (amps !== 0) sum += volts(nets[pin]!) * amps;
    }
    return sum;
  }

  /** Works out `amps` as of now, but for pins that are joined by metal: see `readJoined`. */
  read(): void {
    const { amps, raw, sums, plan, engine, gave } = this;
    engine.pinAmps(raw);
    amps.fill(0);
    plan.pinAt.forEach((at, i) => {
      if (at >= 0) amps[at]! += raw[i]!;
    });
    for (const { at, doc } of plan.generators) {
      const [out, gnd] = [engine.netVolts(doc.out), engine.netVolts(doc.gnd)].map((v) => (Number.isFinite(v) ? v : 0));
      amps[at] = (out! - gnd! - engine.openVolts(doc)) / GENERATOR_OHMS;
      amps[at + 1] = -amps[at]!;
    }
    const gives = (b: Battery, out: number): void => {
      gave[b.index] = out;
      amps[b.at]! -= out;
      amps[b.back]! += out;
    };
    for (const b of plan.soft) gives(b, engine.given(b.id)?.amps ?? 0);
    for (const b of plan.shorted) gives(b, b.limit);
    if (!plan.rails.length) return;
    // What a fixed supply gives is whatever is still missing at the net it holds. The outermost come first.
    sums.fill(0);
    for (let at = 0; at < amps.length; at++) sums[plan.nets[this.netOf[at]!]!]! += amps[at]!;
    for (let i = plan.rails.length - 1; i >= 0; i--) {
      const { battery, far } = plan.rails[i]!;
      const missing = sums[far]!;
      const up = far === battery.plus;
      gives(battery, up ? missing : -missing);
      sums[up ? battery.minus : battery.plus]! += missing;
    }
  }

  /**
   * In which order the currents of pins joined by metal can be worked out. What goes into each such pin is whatever is
   * still missing at its own net, and what goes into all the pins of one piece of metal is what the engine has for it.
   * Where metal joins the same two nets twice, nobody can say which way the current takes: the second way gets none.
   */
  private inOrder(metal: readonly (readonly number[])[]): Link[] {
    const { netCount } = this.netlist;
    const ends = Int32Array.from({ length: netCount + metal.length }, (_, i) => i);
    const of = (n: number): number => {
      while (ends[n] !== n) n = ends[n] = ends[ends[n]!]!;
      return n;
    };
    // Pins of one piece on the same net share what goes into them.
    const ways: { places: number[]; net: number; piece: number }[] = [];
    metal.forEach((places, piece) => {
      const byNet = new Map<number, number[]>();
      for (const place of places) (byNet.get(this.netOf[place]!) ?? byNet.set(this.netOf[place]!, []).get(this.netOf[place]!)!).push(place);
      for (const [net, list] of byNet) {
        const [a, b] = [of(net), of(netCount + piece)];
        if (a === b) continue;
        ends[a] = b;
        ways.push({ places: list, net, piece: netCount + piece });
      }
    });
    const open = new Set(ways);
    const count = new Int32Array(netCount + metal.length);
    for (const { net, piece } of ways) {
      count[net]! += 1;
      count[piece]! += 1;
    }
    // A point with one way left is known: all that is missing there goes that way.
    const order: Link[] = [];
    for (let found = true; found && open.size; ) {
      found = false;
      for (const way of open) {
        const from = count[way.net] === 1 ? way.net : count[way.piece] === 1 ? way.piece : -1;
        if (from < 0) continue;
        order.push({ places: way.places, from, to: from === way.net ? way.piece : way.net });
        open.delete(way);
        count[way.net]! -= 1;
        count[way.piece]! -= 1;
        found = true;
      }
    }
    return order;
  }

  /** Gives every ground symbol, and every pin joined to others inside its part, what is still missing at its own net. Call after `read`. */
  readJoined(): void {
    const { amps, want, netOf, metal, links } = this;
    if (!links.length) return;
    const { netCount } = this.netlist;
    want.fill(0);
    metal.forEach((places, piece) => {
      for (const place of places) {
        want[netCount + piece]! += amps[place]!;
        amps[place] = 0;
      }
    });
    for (let at = 0; at < amps.length; at++) want[netOf[at]!]! -= amps[at]!;
    for (const { places, from, to } of links) {
      const into = want[from]!;
      want[to]! -= into;
      for (const place of places) amps[place] = into / places.length;
    }
  }

  /** Volts on a net of the netlist against 0 V. NaN: nothing sets a voltage there. */
  volts(net: number): number {
    const n = this.plan.nets[net];
    return n === undefined || this.plan.adrift[net] ? NaN : this.engine.netVolts(n);
  }

  /** The same at time `t`, for `onQuiet`. */
  voltsAt(net: number, t: number): number {
    return this.plan.adrift[net] ? NaN : this.engine.netVoltsAt(this.plan.nets[net]!, t);
  }

  supplies(): SupplyState[] {
    const { plan, engine } = this;
    const soft = plan.soft.map((b) => {
      const limited = !!engine.given(b.id)?.limited;
      const left = engine.netVolts(b.plus) - engine.netVolts(b.minus);
      return { id: b.id, limited, collapsed: limited && !(left > COLLAPSED * b.volts) };
    });
    return [...soft, ...plan.shorted.map(({ id }) => ({ id, limited: true, collapsed: true }))];
  }

  /** Ends a frame: how bright the LEDs were since the last one, and what the engine finds wrong. */
  finish(): SimResult {
    this.engine.frame();
    return this.engine.snapshot();
  }

  /** With a program stopped at a line, the lights and the meters show what is at this moment, not how it was on average until then. */
  still(): void {
    this.engine.still();
    this.meters = new Meters(this.netlist.parts.length);
    for (const lamp of this.lamps) lamp.lit = 0;
    this.watched = 0;
  }

  /** How bright the light of each board was since this was last asked, 0 to 1, by the board's place in the parts. One that is on no pin is not here. */
  lights(): Map<number, number> {
    const all = new Map(
      this.lamps.map((lamp) => {
        const now = this.volts(lamp.light) - this.volts(lamp.ground) > LIGHT_VOLTS ? 1 : 0;
        return [lamp.index, this.watched > 0 ? Math.min(1, lamp.lit / this.watched) : now];
      }),
    );
    for (const lamp of this.lamps) lamp.lit = 0;
    this.watched = 0;
    return all;
  }

  /** What a multimeter would show for each part, as in `Frame.meters`. Call after `read` and `readJoined`. */
  readMeters(): Float32Array {
    const { parts } = this.netlist;
    const across = (i: number): number => (parts[i]!.nets.length > 1 ? this.volts(parts[i]!.nets[0]!) - this.volts(parts[i]!.nets[1]!) : NaN);
    return this.meters.read(this.time, across, (i) => this.amps[this.offsets[i]!]!, (i) => this.watts(i, (net) => this.volts(net)));
  }

  /** Has `see` called for every stretch of time in which nothing switches, with how each net moves in it. */
  watch(nets: readonly (number | null)[], see: ((from: number, to: number, at: readonly (((t: number) => number) | null)[]) => void) | null): void {
    const { engine, plan } = this;
    const inner = nets.map((n) => (n === null || plan.nets[n] === undefined || plan.adrift[n] ? -1 : plan.nets[n]!));
    engine.lookAt(inner.filter((n) => n >= 0));
    this.see =
      see &&
      ((from, to) =>
        see(
          from,
          to,
          inner.map((n) => {
            if (n < 0) return null;
            const curve = engine.netCurve(n);
            return curve ? (t) => curve.at(t) : (t) => engine.netVoltsAt(n, t);
          }),
        ));
  }
}
