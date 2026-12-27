// The pins of a board or a part as the table and the panel show them: which are listed, and their limits in words.
import { formatValue } from '../logic/values.ts';
import type { ItemPin, PinRole } from './items.ts';

export type PinFilter = 'all' | 'power' | 'ground' | 'digital' | 'analog' | 'pwm' | 'i2c' | 'spi' | 'input' | 'output';

interface HasPins<P extends ItemPin = ItemPin> {
  readonly pins: readonly P[];
}
export interface Filter {
  readonly id: PinFilter;
  readonly name: string;
  has(pin: ItemPin): boolean;
}

const can = (pin: ItemPin, what: RegExp): boolean => pin.functions.some((f) => what.test(f));

/** In the order of the buttons. A pin can be in several: A4 of the Uno is analog, digital and I2C. */
export const FILTERS: readonly Filter[] = [
  { id: 'all', name: 'All', has: () => true },
  { id: 'power', name: 'Power', has: (p) => p.kind === 'power' },
  { id: 'ground', name: 'Ground', has: (p) => p.kind === 'ground' },
  { id: 'digital', name: 'Digital', has: (p) => p.kind === 'digital' || can(p, /^digital pin/) },
  { id: 'analog', name: 'Analog', has: (p) => p.kind === 'analog' || can(p, /^analog (input|output)/) },
  { id: 'pwm', name: 'PWM', has: (p) => can(p, /^PWM$/) },
  { id: 'i2c', name: 'I2C', has: (p) => can(p, /^I2C /) },
  { id: 'spi', name: 'SPI', has: (p) => can(p, /^SPI /) },
];

/** Those of a chip or another part. */
export const PART_FILTERS: readonly Filter[] = [
  ...FILTERS.slice(0, 3),
  { id: 'input', name: 'Inputs', has: (p) => p.kind === 'input' || p.kind === 'both' },
  { id: 'output', name: 'Outputs', has: (p) => p.kind === 'output' || p.kind === 'both' },
];

export const KIND_NAME: Readonly<Record<PinRole, string>> = {
  power: 'Power',
  ground: 'Ground',
  digital: 'Digital',
  analog: 'Analog',
  control: 'Control',
  other: 'Other',
  input: 'Input',
  output: 'Output',
  both: 'In and out',
  passive: 'Passive',
  none: 'Not used',
};

/** The pins of one filter that hold every word typed, in the order of the board. */
export function findPins<P extends ItemPin>({ pins }: HasPins<P>, text: string, filter: PinFilter): P[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const group = [...FILTERS, ...PART_FILTERS].find((f) => f.id === filter);
  return pins.filter((pin) => {
    if (group && !group.has(pin)) return false;
    const hay = [pin.number ?? '', pin.name, pin.id, pin.chip ?? '', KIND_NAME[pin.kind], ...pin.functions].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** How many pins each filter holds, for the numbers on the buttons. */
export const filterCounts = ({ pins }: HasPins, filters: readonly Filter[] = FILTERS): Partial<Record<PinFilter, number>> =>
  Object.fromEntries(filters.map((f) => [f.id, pins.filter((p) => f.has(p)).length]));

export interface Limits {
  readonly volts: string;
  readonly amps: string;
}

/** `usual`: the currents of this board are what a pin usually drives, not limits. Then they are not shown as limits. */
export function limitsOf({ kind, volts = null, amps = null }: Pick<ItemPin, 'kind' | 'volts' | 'amps'>, usual = false): Limits {
  const most = volts === null ? 'No limit is confirmed' : kind === 'ground' ? '0 V: this is ground' : `${formatValue(volts, 'V')} at most`;
  const flow =
    amps === null
      ? kind === 'ground'
        ? 'Everything the board takes flows back here'
        : 'Not given for this pin'
      : amps === 0
        ? 'None: it cannot drive anything'
        : usual
          ? `About ${formatValue(amps, 'A')}, no hard limit`
          : `${formatValue(amps, 'A')} at most`;
  return { volts: most, amps: flow };
}

/** One line about a pin, for a screen reader and for the note beside the pointer. */
export function pinLine(pin: ItemPin): string {
  const chip = pin.chip !== undefined && pin.chip !== pin.name ? `, chip pin ${pin.chip}` : '';
  const does = pin.functions.join(', ').replace(/\.$/, '');
  const name = pin.number === undefined ? pin.name : `Pin ${pin.number}, ${pin.name}`;
  return `${name}: ${KIND_NAME[pin.kind].toLowerCase()}${chip}.${does && ` ${does}.`}${pin.warning === undefined ? '' : ` Warning: ${pin.warning}`}`;
}

/** The pin after or before this one in a list, going round. Without a pin: the first or the last. */
export function stepPin<P extends ItemPin>(list: readonly P[], from: string | null, back: boolean): P | undefined {
  if (!list.length) return undefined;
  const at = list.findIndex((p) => p.id === from);
  if (at < 0) return back ? list.at(-1) : list[0];
  return list[(at + (back ? -1 : 1) + list.length) % list.length];
}
