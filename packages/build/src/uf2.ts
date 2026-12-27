// The UF2 file a Raspberry Pi Pico takes from its drive. It is looked at before it is copied to a board: a file for
// another chip, or half a file, must never get there. Format: https://github.com/microsoft/uf2 (read on 2026-12-27).
const BLOCK = 512;
const START = 0x0a324655;
const SECOND = 0x9e5d5157;
const END = 0x0ab16f30;
const HAS_FAMILY = 0x2000;
const NOT_FLASH = 0x1;
/** The chip each block says it is for. */
export const RP2040 = 0xe48bff56;

/** What is wrong with a UF2 file for this chip, in plain words. Undefined when it is whole and for this chip. */
export function uf2Problem(bytes: Uint8Array, family = RP2040): string | undefined {
  if (bytes.length === 0 || bytes.length % BLOCK !== 0) return 'The file is not whole.';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length / BLOCK;
  let flash = 0;
  for (let n = 0; n < count; n++) {
    const word = (at: number): number => view.getUint32(n * BLOCK + at, true);
    if (word(0) !== START || word(4) !== SECOND || word(508) !== END) return 'The file is damaged.';
    const flags = word(8);
    if (flags & NOT_FLASH) continue;
    flash++;
    // Where the block goes: the flash of the chip begins at 0x10000000 and is 16 MB at most.
    if (word(16) > 476 || word(12) < 0x10000000 || word(12) + word(16) > 0x11000000) return 'The file is damaged.';
    if (!(flags & HAS_FAMILY) || word(28) !== family) return 'The file is for another chip.';
    if (word(20) !== n || word(24) !== count) return 'The file is not whole.';
  }
  return flash > 0 ? undefined : 'The file holds no program.';
}
