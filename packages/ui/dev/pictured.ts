// The parts that have a picture file: what make-pictures.mjs draws and what the test of the files expects.
import type { PartDef } from '@anu/contract';
import { BOARDS } from '@anu/boards';
import { PARTS } from '@anu/parts';
import { itemsOf, pictureOf } from '../src/boards/items.ts';

const REAL = PARTS.filter((p) => p.body);

/** Every part that a list asks a picture for: all that have a body, and a made-up one for a board that is only shown. */
export const PICTURED: readonly PartDef[] = [
  ...REAL,
  ...itemsOf(BOARDS, PARTS).flatMap((item) => {
    const def = pictureOf(item);
    return def?.body && !REAL.some((p) => p.type === def.type) ? [def] : [];
  }),
];
