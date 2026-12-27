// What all chips of the 74HC and 74LS families have in common, and what turns a logic chip's data into a part.
import type { Fact, LogicTable, PartDef } from '@anu/contract';
import { dip } from './body.ts';
import { chipBox, type ChipPin, type Gate } from './chip-box.ts';
import { facts } from './facts.ts';

/** What the data sheet of one chip says that is not the same for its whole family. */
export interface Sheet {
  /** Texas Instruments' number of the document, for example SCLS181. */
  readonly id: string;
  /** Its file on ti.com, when it is not `sn` and the type. */
  readonly file?: string;
  /** 74HC: the most one output may carry, and the whole chip, mA. */
  readonly most?: readonly [output: number, chip: number];
  /** 74LS: what an output takes when low, and gives when high, mA. 0: it only pulls low. */
  readonly drive?: readonly [low: number, high: number];
  readonly timing?: Readonly<Record<string, string>>;
  /** What counts as high and low at an input, when it is not what the rest of the family takes. */
  readonly levels?: Readonly<Record<string, string>>;
}

export interface LogicChip {
  /** What comes after 74HC or 74LS. */
  readonly number: string;
  readonly does: string;
  readonly about: string;
  readonly words: readonly string[];
  /** GND is written as `GND` and the supply as `VCC`. */
  readonly pins: readonly (ChipPin | 'GND' | 'VCC')[];
  readonly gate?: Gate;
  /** Half the width of its box. */
  readonly half?: number;
  readonly table?: Omit<LogicTable, 'source'>;
  readonly hc?: Sheet;
  readonly ls?: Sheet;
}

type Family = 'hc' | 'ls';
const SUPPLY: Readonly<Record<Family, string>> = { hc: '2 to 6 V', ls: '4.75 to 5.25 V' };

/** From when an input is high, and up to when it is low. */
const LEVELS: Readonly<Record<Family, Readonly<Record<string, string>>>> = {
  hc: { 'An input is high from': '3.15 V (with a 4.5 V supply)', 'An input is low up to': '1.35 V (with a 4.5 V supply)' },
  ls: { 'An input is high from': '2 V', 'An input is low up to': '0.8 V' },
};

function factsOf(family: Family, sheet: Sheet, pins: number): Fact[] {
  const [output, chip] = sheet.most ?? [25, 50];
  const [low, high] = sheet.drive ?? [8, 0.4];
  const levels = sheet.levels ?? LEVELS[family];
  const own =
    family === 'hc'
      ? [
          ...facts(0, 'electrical', { 'Supply voltage': '2 to 6 V, usually 5 V or 3.3 V', ...levels }),
          ...facts(0, 'limits', { 'Supply voltage': '7 V', 'Current of one output': `${output} mA`, 'Current of the whole chip': `${chip} mA` }),
        ]
      : [
          ...facts(0, 'electrical', { 'Supply voltage': '4.75 to 5.25 V', ...levels, 'Current a low output takes': `${low} mA`, ...(high ? { 'Current a high output gives': `${high} mA` } : {}) }),
          ...facts(0, 'limits', { 'Supply voltage': '7 V' }),
        ];
  return [...own, ...facts(0, 'timing', sheet.timing ?? {}), ...facts(0, 'package', { Package: `DIP-${pins} (300 mil), fits over the gap of a breadboard` })];
}

function partOf(chip: LogicChip, family: Family, sheet: Sheet): PartDef {
  const type = `74${family}${chip.number}`;
  const title = type.toUpperCase();
  const pins = chip.pins.map((pin): ChipPin => {
    if (pin === 'GND') return ['gnd', 'GND', 'GND', 'ground', '0 V. Join it to the ground of the circuit.'];
    if (pin === 'VCC') return ['vcc', 'VCC', `VCC (${SUPPLY[family]})`, 'power', 'The supply. Put 100 nF close to it.'];
    return pin;
  });
  const url = `https://www.ti.com/lit/ds/symlink/${sheet.file ?? `sn${type}`}.pdf`;
  return {
    type,
    name: `${title} ${chip.does}`,
    category: 'logic',
    about: family === 'hc' ? chip.about : `${chip.about} The older 74LS family, for 5 V only.`,
    words: ['logic', 'chip', 'ic', 'digital', 'ttl', `74${chip.number}`, family === 'hc' ? `74ls${chip.number}` : `74hc${chip.number}`, ...chip.words],
    prefix: 'U',
    ...chipBox(pins, title, chip.half ?? 3, chip.gate),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, logic table, supply and output limits', title: `Texas Instruments SN${title} datasheet (${sheet.id})`, url }],
    body: dip(pins.map(([id]) => id), `SN${title}N`),
    facts: factsOf(family, sheet, pins.length),
    ...(chip.table ? { logic: { ...chip.table, source: 0 } } : {}),
    page: url,
  };
}

/** The parts of one chip: one for each family that Anu can simulate. */
export const logicParts = (chip: LogicChip): PartDef[] => (['hc', 'ls'] as const).flatMap((family) => (chip[family] ? [partOf(chip, family, chip[family])] : []));

/** The fastest clock, MHz: what a typical chip manages, and what every one does. */
export const clock = (typical: number, sure: number): Pick<Sheet, 'timing'> => ({ timing: { 'Fastest clock': `${sure} MHz for sure, ${typical} MHz typical` } });

/** A logic table from lines such as "L X | H": the inputs, then the outputs. */
export const table = (inputs: string, outputs: string, ...rows: readonly string[]): Omit<LogicTable, 'source'> => ({
  inputs: inputs.split(' '),
  outputs: outputs.split(' '),
  rows: rows.map((row) => row.split(' ').filter((cell) => cell !== '|')),
});
