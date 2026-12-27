// Turns a netlist into what the engine takes: which net is 0 V, which nets a supply holds, and everything else.
import type { Netlist, NetPart, PartId } from '@anu/contract';
import type { CircuitDoc, GeneratorDoc, PartDoc, SupplyDoc } from '../vendor/bredbord/index.js';
import { deviceOf, numberOf } from './devices.ts';
import type { Loaded } from './program.ts';

/** A battery, or the supply inside a board, with its place in `Frame.amps` and its nets in the engine. */
export interface Battery {
  /** The part it is, or is in. */
  readonly id: PartId;
  /** Its number among all of them. */
  readonly index: number;
  /** Where its plus pin and its minus pin are in `Frame.amps`. */
  readonly at: number;
  readonly back: number;
  /** A part of its own, and not inside a board. */
  readonly own: boolean;
  readonly plus: number;
  readonly minus: number;
  readonly volts: number;
  readonly limit: number;
}

export interface Plan {
  readonly doc: CircuitDoc;
  /** The engine's net for each net of the netlist. All grounds are one. */
  readonly nets: Int32Array;
  /** 1 for each net that no ground and no supply gives a voltage to. By the netlist's numbers. */
  readonly adrift: Uint8Array;
  /** For each pin of each engine part in turn, its place in `Frame.amps`. -1: none. */
  readonly pinAt: Int32Array;
  readonly batteries: readonly Battery[];
  /** Batteries that hold a net at a fixed voltage, each after the one it stands on; `far` is the net it holds. */
  readonly rails: readonly { readonly battery: Battery; readonly far: number }[];
  /** Batteries the engine works out as sources with a current limit. */
  readonly soft: readonly Battery[];
  /** Batteries with both ends on the same net. */
  readonly shorted: readonly Battery[];
  readonly generators: readonly { readonly at: number; readonly doc: GeneratorDoc }[];
  /** Supplies in a circuit with no ground anywhere in it. */
  readonly ungrounded: readonly PartId[];
  /** Pins that are one piece of metal, by their places in `Frame.amps`: all ground symbols, and such pins inside a part. */
  readonly metal: readonly (readonly number[])[];
}

/** Every real circuit leaks a little to ground. */
const LEAK_OHMS = 1e9;

/** Which things are joined, however long the way. */
class Groups {
  private readonly parent: Int32Array;
  constructor(count: number) {
    this.parent = Int32Array.from({ length: count }, (_, i) => i);
  }
  of(n: number): number {
    const { parent } = this;
    while (parent[n] !== n) n = parent[n] = parent[parent[n]!]!;
    return n;
  }
  join(a: number, b: number): void {
    this.parent[this.of(a)] = this.of(b);
  }
}

/**
 * `limited` are the batteries that have reached their current limit. The engine works those out as part of the circuit;
 * the rest hold their nets at a fixed voltage, which is much quicker. `programs` is what each board is to run.
 */
export function planOf(netlist: Netlist, pressed: ReadonlySet<PartId>, limited: ReadonlySet<PartId>, programs: ReadonlyMap<PartId, Loaded> = new Map()): Plan {
  const { netCount, parts } = netlist;
  for (const p of parts) for (const n of p.nets) if (!(Number.isInteger(n) && n >= 0 && n < netCount)) throw new Error(`Part ${p.id} is on net ${n}, which does not exist`);

  const offsets: number[] = [];
  let pins = 0;
  for (const p of parts) {
    offsets.push(pins);
    pins += p.nets.length;
  }

  // Nets joined by metal are one net to the engine.
  const wired = new Groups(netCount);
  const grounds: number[] = [];
  const metal: number[][] = [[]];
  parts.forEach((p, i) => {
    if (p.type === 'ground')
      p.nets.forEach((n, pin) => {
        grounds.push(n);
        metal[0]!.push(offsets[i]! + pin);
      });
    for (const group of deviceOf(p.type)?.joined ?? []) {
      const there = group.filter((pin) => pin < p.nets.length);
      for (const pin of there) wired.join(p.nets[pin]!, p.nets[there[0]!]!);
      if (there.length > 1) metal.push(there.map((pin) => offsets[i]! + pin));
    }
  });
  for (const n of grounds) wired.join(n, grounds[0]!);
  const nets = Int32Array.from({ length: netCount }, (_, i) => wired.of(i));
  const ground = grounds.length ? nets[grounds[0]!]! : -1;
  const net = (p: NetPart, pin: number): number => {
    const n = p.nets[pin];
    if (n === undefined) throw new Error(`Part ${p.id} (${p.type}) has no pin ${pin + 1}`);
    return nets[n]!;
  };

  let count = netCount;
  const docs: PartDoc[] = [];
  const pinAt: number[] = [];
  const batteries: Battery[] = [];
  const generators: { at: number; doc: GeneratorDoc }[] = [];
  const islands = new Groups(netCount);
  const reached: number[] = [];
  parts.forEach((p, i) => {
    const at = offsets[i]!;
    if (p.type === 'battery') {
      batteries.push({ id: p.id, index: batteries.length, at, back: at + 1, own: true, plus: net(p, 0), minus: net(p, 1), volts: Math.max(0, numberOf(p, 'volts')), limit: Math.max(1e-6, numberOf(p, 'limit')) });
      islands.join(net(p, 0), net(p, 1));
    } else if (p.type === 'generator') {
      const wave = p.props.wave === 'square' || p.props.wave === 'triangle' ? p.props.wave : 'sine';
      const hz = Math.max(1e-6, numberOf(p, 'hz'));
      // Ours is set by its amplitude, the engine's from bottom to top.
      generators.push({ at, doc: { id: p.id, out: net(p, 0), gnd: net(p, 1), wave, hz, volts: 2 * numberOf(p, 'volts'), offset: numberOf(p, 'offset') } });
      islands.join(net(p, 0), net(p, 1));
    }
    const device = deviceOf(p.type);
    if (!device) return;
    for (const { plus, minus, volts, limit } of device.gives?.(p) ?? [])
      batteries.push({ id: p.id, index: batteries.length, at: at + plus, back: at + minus, own: !device.board, plus: net(p, plus), minus: net(p, minus), volts, limit });
    const joined = p.nets.flatMap((_, pin) => (device.insulated?.includes(pin) ? [] : [net(p, pin)]));
    for (const n of joined) islands.join(n, joined[0]!);
    if (joined.length) reached.push(joined[0]!);
    /** Points inside the part that more than one of its pieces is on. */
    const points = new Map<number, number>();
    const inside = (point: number): number => points.get(point) ?? points.set(point, count++).get(point)!;
    device.pieces.forEach((piece, k) => {
      if (piece.when && !piece.when(p)) return;
      docs.push({
        id: k ? `${p.id}~${k}` : p.id,
        def: typeof piece.def === 'string' ? piece.def : piece.def(p),
        pins: piece.pins.map((pin) => (pin === -1 ? count++ : pin < 0 ? inside(pin) : net(p, pin))),
        ...piece.set?.(p, pressed.has(p.id), programs.get(p.id)),
      });
      for (const pin of piece.pins) pinAt.push(pin < 0 ? -1 : at + pin);
    });
  });

  // Every circuit needs one point to count from: its ground, or else the minus of its first supply, or else anywhere.
  const zero = new Map<number, number>();
  const known = new Set<number>();
  const offer = (n: number, counts: boolean): void => {
    const island = islands.of(n);
    if (!zero.has(island)) zero.set(island, n);
    if (counts) known.add(island);
  };
  if (ground >= 0) offer(ground, true);
  const grounded = ground < 0 ? -1 : islands.of(ground);
  for (const b of batteries) offer(b.minus, true);
  for (const { doc } of generators) offer(doc.gnd, true);
  for (const n of reached) offer(n, false);

  const rails = new Map<number, number>([...zero.values()].map((n) => [n, 0]));
  const held: { battery: Battery; far: number }[] = [];
  const shorted = batteries.filter((b) => b.plus === b.minus);
  let left = batteries.filter((b) => b.plus !== b.minus && !limited.has(b.id));
  for (let before = -1; left.length !== before; ) {
    before = left.length;
    left = left.filter((battery) => {
      const [up, down] = [rails.get(battery.plus), rails.get(battery.minus)];
      if ((up === undefined) === (down === undefined)) return true;
      const far = up === undefined ? battery.plus : battery.minus;
      rails.set(far, up === undefined ? down! + battery.volts : up - battery.volts);
      held.push({ battery, far });
      return false;
    });
  }
  const fixed = new Set(held.map(({ battery }) => battery));
  const soft = batteries.filter((b) => b.plus !== b.minus && !fixed.has(b));

  // A battery that is only joined to 0 V by something that lets no current through still works by itself.
  for (const b of soft)
    if (!limited.has(b.id) && !rails.has(b.plus) && !rails.has(b.minus)) {
      docs.push({ id: `${b.id}~leak`, def: 'resistor', pins: [b.minus, zero.get(islands.of(b.minus))!], value: LEAK_OHMS });
      pinAt.push(-1, -1);
    }

  const adrift = Uint8Array.from(nets, (n) => (known.has(islands.of(n)) ? 0 : 1));
  const crowd = new Map<number, number>();
  for (const p of parts) {
    const first = p.nets[0];
    if (first === undefined) continue;
    const island = islands.of(nets[first]!);
    crowd.set(island, (crowd.get(island) ?? 0) + 1);
  }
  const lost = (n: number): boolean => islands.of(n) !== grounded && (crowd.get(islands.of(n)) ?? 0) > 1;
  const supplies: SupplyDoc[] = soft.map(({ id, plus, minus, volts, limit }) => ({ id, plus, minus, volts, limit }));
  return {
    doc: { nets: count, rails, parts: docs, supplies, generators: generators.map((g) => g.doc) },
    nets,
    adrift,
    pinAt: Int32Array.from(pinAt),
    batteries,
    rails: held,
    soft,
    shorted,
    generators,
    // A board has a ground of its own to count from.
    ungrounded: [...batteries.filter((b) => b.own && lost(b.minus)).map((b) => b.id), ...generators.filter((g) => lost(g.doc.gnd)).map((g) => g.doc.id)],
    metal: metal.filter((places) => places.length > 0),
  };
}
