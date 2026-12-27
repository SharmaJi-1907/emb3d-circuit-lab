// Turns what the user wrote or built into what a board of the engine takes.
import type { BoardProgram } from '@anu/contract';
import { makeEsp32, makePico, PICO_FLASH } from '../../vendor/bredbord/index.js';
import { isAvr, programOf, type AvrName, type Loaded } from '../program.ts';
import type { Assets } from './assets.ts';
import { saveFiles, type PythonFile } from './micropython.ts';
import { flashOf } from './uf2.ts';

/** The chip a board has, which decides what it can run. */
export type BoardChip = AvrName | 'rp2040' | 'esp32';

const NAMES: Readonly<Record<BoardProgram['kind'], string>> = {
  hex: 'it takes no Intel HEX files, which are for boards with an AVR chip',
  uf2: 'it takes no UF2 files, which are for the Raspberry Pi Pico',
  python: 'it cannot run Python',
};

/** Makes `program` ready for a board with this chip. Throws an Error that says in plain words why it cannot be. */
export async function load(chip: BoardChip, program: BoardProgram, assets: Assets, signal: AbortSignal): Promise<Loaded> {
  if (isAvr(chip) && program.kind === 'hex') return programOf(program.hex, chip);
  if (chip === 'rp2040' && program.kind !== 'hex') return pico(program, assets, signal);
  if (chip === 'esp32' && program.kind === 'python') return esp32(program.files, assets, signal);
  throw new Error(NAMES[program.kind]);
}

async function pico(program: Exclude<BoardProgram, { kind: 'hex' }>, assets: Assets, signal: AbortSignal): Promise<Loaded> {
  const [core, rom, uf2] = await Promise.all([assets.core('rp2040.wasm'), assets.bytes('rp2040-bootrom-b2.bin'), program.kind === 'uf2' ? program.bytes : assets.bytes('micropython-pico.uf2')]);
  let flash = flashOf(uf2, PICO_FLASH);
  if (program.kind === 'python') {
    const chip = makePico(core, rom, flash);
    await saveFiles(chip, program.files, signal);
    flash = chip.flash();
  }
  return { image: { make: () => makePico(core, rom, flash) } };
}

/** Where the image from micropython.org goes in the flash of an ESP32. */
const ESP32_IMAGE_AT = 0x1000;

async function esp32(files: readonly PythonFile[], assets: Assets, signal: AbortSignal): Promise<Loaded> {
  const [core, rom, python] = await Promise.all([assets.core('esp32.wasm'), assets.bytes('esp32-rom.elf'), assets.bytes('micropython-esp32.bin')]);
  const chip = makeEsp32(core, rom, [{ at: ESP32_IMAGE_AT, bytes: python }], false);
  await saveFiles(chip, files, signal);
  const pieces = [{ at: 0, bytes: chip.flash() }];
  return { image: { make: () => makeEsp32(core, rom, pieces) } };
}
