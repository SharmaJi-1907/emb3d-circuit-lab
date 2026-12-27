// Words inside a symbol. A symbol cannot measure its text, so this knows about how wide the letters of the window are.
import type { Shape } from '@anu/contract';

/** Parts of the letter height. Anything else is as wide as a digit. */
const WIDE: readonly (readonly [letters: RegExp, width: number])[] = [
  [/[MW]/, 0.88],
  [/[CDGHNOQRU&~]/, 0.74],
  [/[ABEKPSVXYZ]/, 0.68],
  [/[L]/, 0.62],
  [/[Iijltfr/'.: ]/, 0.36],
];
const widthOf = (text: string): number => [...text].reduce((sum, c) => sum + (WIDE.find(([letters]) => letters.test(c))?.[1] ?? 0.58), 0);

/** A word that starts, or on the right side ends, at `x`: `side` is -1 for the left side of the symbol and 1 for the right. */
export const label = (text: string, side: number, x: number, y: number, size: number): Shape => ({ text, at: [side * (Math.abs(x) - (widthOf(text) * size) / 2), y], size });
