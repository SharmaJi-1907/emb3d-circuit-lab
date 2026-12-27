// The name of a board for arduino-cli is written in three places: here, in the list of packs, and in the Code screen. They have to agree.
import type { BoardId } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { describe, expect, it } from 'vitest';
import { KNOWN } from '../../build/src/catalogue.ts';
import { VIRTUAL } from '../../ui/src/code/boards.ts';
import { boardOf, BOARDS } from '../src/index.ts';

const packOf = (id: string): string => id.split(':').slice(0, 2).join(':');
const OFFERED: ReadonlySet<BoardId> = new Set(KNOWN.flatMap((pack) => pack.boards.map((b) => b.id)));
/** Boards whose pack Anu does not offer yet. */
const NO_PACK = ['uno-r4-minima', 'picow', 'pico2', 'pico2w', 'xiao-rp2040', 'teensy40', 'microbit-v2'];
/** Boards whose pack Anu offers, but its short list leaves them out: all boards of a pack show once it is installed. */
const NOT_LISTED = ['xiao-esp32c3'];

describe('the names of the boards for building', () => {
  it.each(Object.entries(VIRTUAL))('%s has the same name in the Code screen', (type, { board }) => {
    const def = PARTS.find((p) => p.type === type);
    expect(def?.board, type).toBeDefined();
    expect(boardOf(def?.board ?? '')?.build).toBe(board);
  });

  it.each(BOARDS.map((b) => [b.id, b] as const))('%s has the name that the list of packs has', (id, { build }) => {
    if (NO_PACK.includes(id)) expect(KNOWN.map((pack) => pack.id)).not.toContain(packOf(build));
    else if (NOT_LISTED.includes(id)) expect([KNOWN.some((pack) => pack.id === packOf(build)), OFFERED.has(build)]).toEqual([true, false]);
    else expect([...OFFERED]).toContain(build);
  });

  it('gives no two boards the same name', () => {
    expect(new Set(BOARDS.map((b) => b.build)).size).toBe(BOARDS.length);
  });
});
