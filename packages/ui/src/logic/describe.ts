// A circuit in words, for the text list, the inspector and people who use a screen reader.
import type { Circuit, End, Part, PartDef } from '@anu/contract';
import { isPinEnd, propOf } from '@anu/contract';
import { endKey, type DefOf, type Nets } from '@anu/document';
import { formatValue } from './values.ts';

/** `A (anode, +)` is long; beside a label `A` is enough. A bare number needs the word "pin". */
export function shortPin(def: PartDef | undefined, pin: string): string {
  const name = (def?.pins.find((p) => p.id === pin)?.name ?? pin).replace(/\s*\(.*\)$/, '');
  return /^\d+$/.test(name) ? `pin ${name}` : name;
}

export function endName(circuit: Circuit, defOf: DefOf, end: End): string {
  if (!isPinEnd(end)) return 'a wire';
  const part = circuit.parts.get(end.part);
  if (!part) return 'a part';
  const def = defOf(part.type);
  return def?.pins.length === 1 ? part.label : `${part.label} ${shortPin(def, end.pin)}`;
}

/** Every pin on each net. */
export function pinsByNet(circuit: Circuit, defOf: DefOf, nets: Nets): Map<number, End[]> {
  const all = new Map<number, End[]>();
  for (const part of circuit.parts.values()) {
    for (const pin of defOf(part.type)?.pins ?? []) {
      const end = { part: part.id, pin: pin.id };
      const net = nets.of(end);
      if (net === undefined) continue;
      const list = all.get(net);
      if (list) list.push(end);
      else all.set(net, [end]);
    }
  }
  return all;
}

/** What a pin or wire end is joined to, itself left out. */
export function joinedTo(circuit: Circuit, defOf: DefOf, nets: Nets, end: End, pins = pinsByNet(circuit, defOf, nets)): string[] {
  const net = nets.of(end);
  if (net === undefined) return [];
  return (pins.get(net) ?? []).filter((e) => endKey(e) !== endKey(end)).map((e) => endName(circuit, defOf, e));
}

/** The value shown beside the symbol, and how a switch or a slider stands: a symbol cannot show that. */
export function shownValue(part: Part, def: PartDef | undefined): string {
  return [...new Set([def?.shows, def?.controls])]
    .map((key) => (def && key ? propText(part, def, key) : ''))
    .filter(Boolean)
    .join(', ');
}

function propText(part: Part, def: PartDef, key: string): string {
  const prop = def.props.find((p) => p.key === key);
  const value = propOf(def, part.props, key);
  if (prop?.kind === 'number') return typeof value === 'number' ? formatValue(value, prop.unit) : '';
  if (prop?.kind === 'choice') return prop.options.find((o) => o.value === value)?.label ?? '';
  return value ? 'On' : 'Off';
}

export const listWords = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
