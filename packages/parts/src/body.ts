// How a real part stands on a breadboard: helpers for `PartDef.body`. Lengths are millimetres.
import type { Body, Leg } from '@anu/contract';

/** Legs side by side in one row, `step` holes apart. */
export const inRow = (pins: readonly string[], step = 1): Leg[] => pins.map((pin, i) => ({ pin, col: i * step, row: 0 }));

/** Legs in two rows as chips have them: pin 1 at the near left, along the near row, and back along the far one. */
export const inTwoRows = (pins: readonly string[], across = 3): Leg[] => {
  const side = pins.length / 2;
  return pins.map((pin, i) => (i < side ? { pin, col: i, row: 0 } : { pin, col: pins.length - 1 - i, row: across }));
};

/** How long a plastic DIP is, by its number of pins (Texas Instruments' package N, and P for 8 pins). */
const DIP_LONG: Readonly<Record<number, number>> = { 8: 9.8, 14: 19.3, 16: 19.3, 20: 24.3 };

export const dip = (pins: readonly string[], marking: string): Body => ({
  shape: 'dip',
  mounts: 'gap',
  legs: inTwoRows(pins),
  size: [DIP_LONG[pins.length] ?? 1.27 * pins.length, 6.35, 4.6],
  marking,
});

export const to92 = (pins: readonly string[], marking: string): Body => ({ shape: 'to92', mounts: 'board', legs: inRow(pins), size: [4.7, 3.7, 9], marking });

/** Standing up, its metal back away from the viewer. */
export const to220 = (pins: readonly string[], marking: string): Body => ({ shape: 'to220', mounts: 'board', legs: inRow(pins), size: [10.2, 4.5, 19], marking });
