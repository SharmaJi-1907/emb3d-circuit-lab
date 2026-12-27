// The simulator knows the current into each pin, not in each wire. Wires that form a tree give only one possible answer,
// so it is worked out from the outside in. In a ring of wires the current could split in any way: then nobody knows.
import type { Circuit, PartId } from '@anu/contract';
import { isPinEnd } from '@anu/contract';
import { endKey } from '@anu/document';

/** Amps in each wire, from its end `a` to its end `b`. NaN where it cannot be known. */
export type WireCurrents = (amps: Float32Array) => ReadonlyMap<string, number>;

interface Node {
  /** Where this pin's current is in `Frame.amps`; -1 for a junction. */
  readonly slot: number;
  readonly edges: { readonly wire: string; readonly to: string; readonly forward: boolean }[];
}

/** One wire to work out: everything that flows into `node` through it comes from the pins behind it. */
interface Step {
  readonly wire: string;
  readonly node: number;
  readonly next: number;
  /** Whether the wire's `b` end is at `node`. */
  readonly forward: boolean;
}

/** Works out the order once for a circuit. The answer is then quick for every frame. */
export function planCurrents(circuit: Circuit, slotOf: (part: PartId, pin: string) => number | undefined): WireCurrents {
  const nodes = new Map<string, Node>();
  const nodeOf = (end: Parameters<typeof endKey>[0]): Node => {
    const key = endKey(end);
    let node = nodes.get(key);
    if (!node) nodes.set(key, (node = { slot: isPinEnd(end) ? (slotOf(end.part, end.pin) ?? -2) : -1, edges: [] }));
    return node;
  };
  for (const w of circuit.wires.values()) {
    nodeOf(w.a).edges.push({ wire: w.id, to: endKey(w.b), forward: false });
    nodeOf(w.b).edges.push({ wire: w.id, to: endKey(w.a), forward: true });
  }
  const keys = [...nodes.keys()];
  const number = new Map(keys.map((key, i) => [key, i]));
  const left = keys.map((key) => nodes.get(key)!.edges.length);
  const done = new Set<string>();
  const steps: Step[] = [];
  const leaves = keys.flatMap((_, i) => (left[i] === 1 ? [i] : []));
  for (let i = leaves.pop(); i !== undefined; i = leaves.pop()) {
    const edge = nodes.get(keys[i]!)!.edges.find((e) => !done.has(e.wire));
    if (!edge) continue;
    done.add(edge.wire);
    const next = number.get(edge.to)!;
    steps.push({ wire: edge.wire, node: i, next, forward: edge.forward });
    left[i]!--;
    if (--left[next]! === 1) leaves.push(next);
  }
  const rings = [...circuit.wires.keys()].filter((id) => !done.has(id));

  // Pins on the same net, to fill in the one unknown current of a net: together they add up to nothing.
  const groups: number[][] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    const group: number[] = [];
    const todo = [key];
    seen.add(key);
    for (let k = todo.pop(); k !== undefined; k = todo.pop()) {
      group.push(number.get(k)!);
      for (const { to } of nodes.get(k)!.edges) if (!seen.has(to)) seen.add(to), todo.push(to);
    }
    groups.push(group);
  }
  const slots = keys.map((key) => nodes.get(key)!.slot);

  return (amps) => {
    const need = Float64Array.from(slots, (slot) => (slot === -1 ? 0 : slot < 0 ? NaN : (amps[slot] ?? NaN)));
    for (const group of groups) {
      const unknown = group.filter((i) => Number.isNaN(need[i]!));
      if (unknown.length === 1) need[unknown[0]!] = -group.reduce((sum, i) => (i === unknown[0] ? sum : sum + need[i]!), 0);
    }
    const flows = new Map<string, number>();
    for (const id of rings) flows.set(id, NaN);
    for (const s of steps) {
      const flow = need[s.node]!;
      flows.set(s.wire, s.forward ? flow : -flow + 0);
      need[s.next]! += flow;
    }
    return flows;
  };
}
