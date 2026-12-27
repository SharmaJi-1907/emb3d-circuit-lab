// A UF2 file as the flash memory it fills. Format: https://github.com/microsoft/uf2
const BLOCK = 512;
const [MAGIC_1, MAGIC_2, MAGIC_END] = [0x0a324655, 0x9e5d5157, 0x0ab16f30];
const [NOT_FLASH, HAS_FAMILY] = [0x1, 0x2000];
const MOST_IN_BLOCK = 476;
const RP2040 = 0xe48bff56;
/** The chips of the Pico 2: its two kinds of processor, and data for either. */
const RP2350 = [0xe48bff59, 0xe48bff5a, 0xe48bff5b, 0xe48bff57, 0xe48bff58];
/** Where the flash begins in the addresses of an RP2040. */
const FLASH_AT = 0x10000000;

/** The flash of an RP2040 with this file in it, `size` bytes. Throws an Error that says what is wrong with the file. */
export function flashOf(uf2: Uint8Array, size: number): Uint8Array {
  const view = new DataView(uf2.buffer, uf2.byteOffset, uf2.byteLength);
  const flash = new Uint8Array(size).fill(0xff);
  let [blocks, mine, wanted, other] = [0, 0, 0, false];
  for (let at = 0; at + BLOCK <= uf2.length; at += BLOCK) {
    const word = (n: number): number => view.getUint32(at + 4 * n, true);
    if (word(0) !== MAGIC_1 || word(1) !== MAGIC_2 || view.getUint32(at + BLOCK - 4, true) !== MAGIC_END) continue;
    blocks += 1;
    const [flags, address, length, family] = [word(2), word(3), word(4), word(7)];
    if (flags & NOT_FLASH) continue;
    if (flags & HAS_FAMILY && family !== RP2040) {
      other ||= RP2350.includes(family);
      continue;
    }
    if (length > MOST_IN_BLOCK) throw new Error('the UF2 file is damaged');
    if (address < FLASH_AT || address + length > FLASH_AT + size) throw new Error('the program does not fit in the flash memory of the Pico');
    flash.set(uf2.subarray(at + 32, at + 32 + length), address - FLASH_AT);
    mine += 1;
    wanted = Math.max(wanted, word(6));
  }
  if (!blocks) throw new Error('this is not a UF2 file');
  if (!mine) throw new Error(other ? 'this program is made for the Pico 2, not for the Pico' : 'this program is not made for the Pico');
  if (mine < wanted) throw new Error('a part of the UF2 file is missing');
  return flash;
}
