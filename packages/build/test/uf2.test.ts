import { describe, expect, it } from 'vitest';
import { uf2Problem } from '../src/index.ts';

/** A whole UF2 file for the RP2040, with one field of one block changed. */
function uf2(change?: { readonly block: number; readonly at: number; readonly value: number }): Uint8Array {
  const count = 4;
  const file = Buffer.alloc(count * 512);
  for (let n = 0; n < count; n++)
    for (const [at, value] of [[0, 0x0a324655], [4, 0x9e5d5157], [8, 0x2000], [12, 0x10000000 + n * 256], [16, 256], [20, n], [24, count], [28, 0xe48bff56], [508, 0x0ab16f30]] as const) file.writeUInt32LE(value, n * 512 + at);
  if (change) file.writeUInt32LE(change.value, change.block * 512 + change.at);
  return new Uint8Array(file);
}

describe('a UF2 file', () => {
  it('is fine when it is whole and for the right chip', () => {
    expect(uf2Problem(uf2())).toBeUndefined();
  });

  it.each([
    ['nothing at all', new Uint8Array(0), 'not whole'],
    ['half a block', uf2().slice(0, 700), 'not whole'],
    ['a missing block', uf2().slice(0, 1536), 'not whole'],
    ['another beginning', uf2({ block: 1, at: 0, value: 1 }), 'damaged'],
    ['another end', uf2({ block: 3, at: 508, value: 1 }), 'damaged'],
    ['the RP2350', uf2({ block: 2, at: 28, value: 0xe48bff59 }), 'another chip'],
    ['no chip named', uf2({ block: 2, at: 8, value: 0 }), 'another chip'],
    ['a place outside the flash', uf2({ block: 0, at: 12, value: 0x20000000 }), 'damaged'],
    ['too much in a block', uf2({ block: 0, at: 16, value: 500 }), 'damaged'],
    ['a block at the wrong place', uf2({ block: 1, at: 20, value: 2 }), 'not whole'],
  ])('with %s is refused', (_, bytes, why) => {
    expect(uf2Problem(bytes)).toContain(why);
  });
});
