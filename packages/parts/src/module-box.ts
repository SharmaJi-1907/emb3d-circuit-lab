// Modules are drawn as a box with their pins down the left side, in the order they are printed on the board.
import type { NumberProp, PartDef, PinDef, Shape } from '@anu/contract';

export type ModulePin = readonly [id: string, short: string, name: string, role: NonNullable<PinDef['role']>, about: string];

const TEXT = 0.7;

interface Look {
  /** Half the width of the box, in grid squares. */
  readonly half?: number;
  /** Pins on the right side: what comes out of the module. */
  readonly right?: readonly ModulePin[];
  /** What it is, drawn under its name around (0, 0). */
  readonly art?: readonly Shape[];
}

export function moduleBox(pins: readonly ModulePin[], label: string, { half = 3, right = [], art = [] }: Look = {}): Pick<PartDef, 'pins' | 'symbol'> {
  const rows = Math.max(pins.length, right.length);
  const top = -Math.floor((rows - 1) / 2);
  const [up, down] = [top - 1.6, top + rows - 0.3];
  const symbol: Shape[] = [{ line: [-half, up, half, up, half, down, -half, down], closed: true }, { text: label, at: [0, up + 0.65], size: TEXT }, ...art];
  const side = (list: readonly ModulePin[], way: -1 | 1): PinDef[] =>
    list.map(([id, short, name, role, about], i): PinDef => {
      const [x, y] = [way * (half + 1), top + i];
      symbol.push({ line: [x, y, way * half, y] }, { text: short, at: [way * (half - 0.2 - 0.3 * TEXT * short.length), y], size: TEXT });
      return { id, name, x, y, role, about };
    });
  return { pins: [...side(pins, -1), ...side(right, 1)], symbol };
}

/** Something round a sensor that the user changes while the circuit runs. */
export const around = (key: string, label: string, unit: string, usual: number, min: number, max: number): NumberProp => ({ kind: 'number', key, label, unit, default: usual, min, max, live: true });

export const ground = (about = '0 V. Join it to the ground of the circuit.'): ModulePin => ['gnd', 'GND', 'GND', 'ground', about];
/** Where no data sheet gives a number, it is the simulator's. */
export const ENGINE = 'The simulator engine (Bredbord, MIT)';

/** For small boards that several makers sell. */
export const READ_THE_LETTERS = ' The order of the pins differs by maker: read the letters on your board before you connect power.';
