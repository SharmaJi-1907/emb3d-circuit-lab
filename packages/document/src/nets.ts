import type { Circuit, End, Netlist, NetPart, PropValue } from '@anu/contract';
import { propOf } from '@anu/contract';
import { endKey } from './edits.ts';
import type { DefOf } from './geometry.ts';

export interface Nets {
  readonly netlist: Netlist;
  /** The net a pin or junction is on, or undefined when it is not in the circuit. */
  of(end: End): number | undefined;
}

/** Finds which pins are joined by wires. Every pin gets a net, also one with nothing on it. */
export function netsOf(circuit: Circuit, defOf: DefOf, rev: number): Nets {
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    let top = key;
    while (parent.get(top) !== top) top = parent.get(top)!;
    while (parent.get(key) !== top) {
      const next = parent.get(key)!;
      parent.set(key, top);
      key = next;
    }
    return top;
  };
  const known = [...circuit.parts.values()].flatMap((part) => {
    const def = defOf(part.type);
    return def ? [{ part, def }] : [];
  });
  for (const { part, def } of known) for (const pin of def.pins) parent.set(endKey({ part: part.id, pin: pin.id }), endKey({ part: part.id, pin: pin.id }));
  for (const id of circuit.junctions.keys()) parent.set(endKey({ junction: id }), endKey({ junction: id }));
  for (const wire of circuit.wires.values()) {
    const [a, b] = [endKey(wire.a), endKey(wire.b)];
    if (parent.has(a) && parent.has(b)) parent.set(root(a), root(b));
  }
  const numbers = new Map<string, number>();
  const numberOf = (key: string): number => {
    const top = root(key);
    let n = numbers.get(top);
    if (n === undefined) numbers.set(top, (n = numbers.size));
    return n;
  };
  const parts = known.map(({ part, def }): NetPart => {
    const props: Record<string, PropValue> = {};
    for (const p of def.props) props[p.key] = propOf(def, part.props, p.key)!;
    return { id: part.id, type: part.type, props, nets: def.pins.map((pin) => numberOf(endKey({ part: part.id, pin: pin.id }))) };
  });
  for (const id of circuit.junctions.keys()) numberOf(endKey({ junction: id }));
  return {
    netlist: { rev, netCount: numbers.size, parts },
    of: (end) => (parent.has(endKey(end)) ? numberOf(endKey(end)) : undefined),
  };
}

