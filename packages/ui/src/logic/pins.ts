// `pins.h`: the names of the parts in the circuit with the board pin each one is on, so that code and circuit agree.
// Anu writes this one file and never the user's own code.
import type { Circuit, End, Part } from '@anu/contract';
import type { DefOf, Nets } from '@anu/document';
import { pinsByNet, shortPin } from './describe.ts';

export const PINS_FILE = 'pins.h';
/** The file is ours, to be written again, as long as it starts with this. */
const OURS = '// Written by Anu from the circuit.';

export interface PinName {
  readonly name: string;
  /** As code has it: `9` or `A0`. */
  readonly pin: string;
  /** What it is, in words: `LED1, through R1`. */
  readonly about: string;
}

/** Current goes straight on through these, so what is behind them is what the pin is for. */
const THROUGH: ReadonlySet<string> = new Set(['resistor', 'ammeter']);
/** These only give or measure a voltage. */
const ASIDE: ReadonlySet<string> = new Set(['ground', 'voltmeter']);
const MOST_THROUGH = 2;

/** `d9` is written 9 and `a0` is written A0. Undefined: not a pin that code can use. */
function inCode(pin: string): string | undefined {
  const [, kind, number] = /^([da])(\d+)$/.exec(pin) ?? [];
  return kind === 'a' ? `A${number}` : number;
}

const word = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Safe in a comment that ends with its line: a backslash there would take in the next one. */
const plain = (text: string): string => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\\]+/gu, ' ').trim();

interface Found {
  readonly end: { readonly part: string; readonly pin: string };
  readonly through: readonly Part[];
}

/** What stands on each pin of a board: the parts on its wire, or behind a resistor on it. */
export function pinNames(circuit: Circuit, defOf: DefOf, nets: Nets, board: Part): PinName[] {
  const all = pinsByNet(circuit, defOf, nets);
  const partOf = (end: End): Part | undefined => ('part' in end ? circuit.parts.get(end.part) : undefined);
  /** A wire that only carries a supply or ground says nothing about what is on it. */
  const rail = (net: number): boolean =>
    (all.get(net) ?? []).some((end) => {
      const part = partOf(end);
      return part && 'pin' in end && (part.type === 'ground' || part.type === 'battery' || (defOf(part.type)?.board !== undefined && inCode(end.pin) === undefined));
    });
  const look = (net: number, through: readonly Part[]): Found[] => {
    const here = (all.get(net) ?? []).flatMap((end) => {
      const part = partOf(end);
      return part && 'pin' in end && part.id !== board.id && !ASIDE.has(part.type) && !through.includes(part) ? [{ part, end }] : [];
    });
    const real = here.filter(({ part }) => !THROUGH.has(part.type));
    if (real.length) return real.map(({ end }) => ({ end, through }));
    const behind = here.flatMap(({ part, end }) => {
      const other = defOf(part.type)?.pins.find((p) => p.id !== end.pin);
      const next = other && nets.of({ part: part.id, pin: other.id });
      return next === undefined || next === net || rail(next) || through.length >= MOST_THROUGH ? [] : look(next, [...through, part]);
    });
    return behind.length ? behind : through.length ? [] : here.map(({ end }) => ({ end, through }));
  };

  const found = (defOf(board.type)?.pins ?? []).flatMap((p) => {
    const pin = inCode(p.id);
    const net = nets.of({ part: board.id, pin: p.id });
    return pin === undefined || net === undefined || rail(net) ? [] : look(net, []).map((f) => ({ ...f, pin }));
  });
  const used = new Set<string>();
  return found.map(({ end, through, pin }) => {
    const part = circuit.parts.get(end.part)!;
    const others = new Set(found.filter((f) => f.end.part === part.id).map((f) => f.pin));
    const short = shortPin(defOf(part.type), end.pin);
    const own = word(short.replace(/^pin /, ''));
    // A part on several pins of the board, such as a motor driver, has a name for each.
    const label = word(part.label);
    // A label with no letter that C++ takes, such as one in Hindi: then the pin says it, but not as
    // `PIN_A3`, which the Arduino core has already.
    const base = label ? [label, ...(others.size > 1 ? [own] : []), 'PIN'].filter(Boolean).join('_') : `PART_ON_${pin}`;
    const first = /^\d/.test(base) ? `PART_${base}` : base;
    let name = first;
    for (let count = 2; used.has(name); count++) name = `${first}_${count}`;
    used.add(name);
    return { name, pin, about: plain(`${part.label}${others.size > 1 ? ` ${short}` : ''}${through.length ? `, through ${through.map((t) => t.label).join(' and ')}` : ''}`) };
  });
}

/** Whether Anu may write this file again. */
export const isOurs = (text: string): boolean => text.startsWith(OURS);

export function pinsHeader(names: readonly PinName[], board: string): string {
  const wide = Math.max(0, ...names.map((n) => n.name.length));
  const lines = names.map((n) => `#define ${n.name.padEnd(wide)} ${n.pin.padEnd(3)} // ${n.about}`);
  return `${OURS} It is written again with every build, so change the circuit and not this file.
// To use the names, put this line at the top of your code: #include "${PINS_FILE}"
#pragma once

${lines.length ? `// The pins of ${plain(board)}\n${lines.join('\n')}` : `// Nothing is joined to a pin of ${plain(board)} yet.`}
`;
}
