// The pins of a board as the table and the panel show them: which are listed, and their limits in words.
import type { BoardDef, BoardPin, PartDef, PinKind } from '@anu/contract';
import { formatValue } from '../logic/values.ts';

export type PinFilter = 'all' | 'power' | 'ground' | 'digital' | 'analog' | 'pwm' | 'i2c' | 'spi';

const can = (pin: BoardPin, what: RegExp): boolean => pin.functions.some((f) => what.test(f));

/** In the order of the buttons. A pin can be in several: A4 of the Uno is analog, digital and I2C. */
export const FILTERS: readonly { readonly id: PinFilter; readonly name: string; has(pin: BoardPin): boolean }[] = [
  { id: 'all', name: 'All', has: () => true },
  { id: 'power', name: 'Power', has: (p) => p.kind === 'power' },
  { id: 'ground', name: 'Ground', has: (p) => p.kind === 'ground' },
  { id: 'digital', name: 'Digital', has: (p) => p.kind === 'digital' || can(p, /^digital pin/) },
  { id: 'analog', name: 'Analog', has: (p) => p.kind === 'analog' || can(p, /^analog (input|output)/) },
  { id: 'pwm', name: 'PWM', has: (p) => can(p, /^PWM$/) },
  { id: 'i2c', name: 'I2C', has: (p) => can(p, /^I2C /) },
  { id: 'spi', name: 'SPI', has: (p) => can(p, /^SPI /) },
];

export const KIND_NAME: Readonly<Record<PinKind, string>> = {
  power: 'Power',
  ground: 'Ground',
  digital: 'Digital',
  analog: 'Analog',
  control: 'Control',
  other: 'Other',
};

/** The pins of one filter that hold every word typed, in the order of the board. */
export function findPins(board: BoardDef, text: string, filter: PinFilter): BoardPin[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const group = FILTERS.find((f) => f.id === filter) ?? FILTERS[0]!;
  return board.pins.filter((pin) => {
    if (!group.has(pin)) return false;
    const hay = [pin.name, pin.id, pin.chip ?? '', KIND_NAME[pin.kind], ...pin.functions].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** How many pins each filter holds, for the numbers on the buttons. */
export const filterCounts = (board: BoardDef): Record<PinFilter, number> =>
  Object.fromEntries(FILTERS.map((f) => [f.id, board.pins.filter((p) => f.has(p)).length])) as Record<PinFilter, number>;

export interface Limits {
  readonly volts: string;
  readonly amps: string;
}

/** `usual`: the currents of this board are what a pin usually drives, not limits. Then they are not shown as limits. */
export function limitsOf(pin: BoardPin, usual = false): Limits {
  const volts = pin.volts === null ? 'No limit is confirmed' : pin.kind === 'ground' ? '0 V: this is ground' : `${formatValue(pin.volts, 'V')} at most`;
  const amps =
    pin.amps === null
      ? pin.kind === 'ground'
        ? 'Everything the board takes flows back here'
        : 'Not given for this pin'
      : pin.amps === 0
        ? 'None: it cannot drive anything'
        : usual
          ? `About ${formatValue(pin.amps, 'A')}, no hard limit`
          : `${formatValue(pin.amps, 'A')} at most`;
  return { volts, amps };
}

/** One line about a pin, for a screen reader and for the note beside the pointer. */
export function pinLine(pin: BoardPin): string {
  const chip = pin.chip !== undefined && pin.chip !== pin.name ? `, chip pin ${pin.chip}` : '';
  return `${pin.name}: ${KIND_NAME[pin.kind].toLowerCase()}${chip}. ${pin.functions.join(', ')}.${pin.warning === undefined ? '' : ` Warning: ${pin.warning}`}`;
}

/** The part of the circuit that stands for this board, when a program can run on it. */
export const partFor = (board: BoardDef, parts: readonly PartDef[]): PartDef | undefined => parts.find((p) => p.board === board.id);

/** The pin after or before this one in a list, going round. Without a pin: the first or the last. */
export function stepPin(list: readonly BoardPin[], from: string | null, back: boolean): BoardPin | undefined {
  if (!list.length) return undefined;
  const at = list.findIndex((p) => p.id === from);
  if (at < 0) return back ? list.at(-1) : list[0];
  return list[(at + (back ? -1 : 1) + list.length) % list.length];
}
