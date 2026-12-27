// Builds debug.elf from the sketch in this folder, the way Anu builds a program for debugging:
//   node packages/build/test/samples/debug/build.ts
// It needs arduino-cli and the arduino:avr pack. The pack is only read, through a link, from ~/.arduino15 or from the
// folder that ANU_TEST_ARDUINO_DATA names. Run it again whenever the sketch or the way of building changes: a test
// with the real arduino-cli compares a fresh build with what debug.elf gives.
// The compiler writes down the folders of the computer it ran on. This repository is public, so they are taken out.
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { foldersOf, Tools } from '../../../src/index.ts';

const here = import.meta.dirname;
const source = process.env.ANU_TEST_ARDUINO_DATA ?? join(homedir(), '.arduino15');
// Always the same folder: its name is written into debug.elf, and the tests know it.
const home = join(tmpdir(), 'anu-debug-sample');
rmSync(home, { recursive: true, force: true });
mkdirSync(join(home, 'data'), { recursive: true });
symlinkSync(join(source, 'packages'), join(home, 'data', 'packages'));
// The folder a build is started from is written down too.
process.chdir(home);

/** The program with these folders of this computer named otherwise. Each new name is as long as the old one, so that nothing in the file moves. */
function without(program: Buffer, folders: readonly string[]): Buffer {
  let text = program.toString('latin1');
  for (const folder of folders) {
    const old = Buffer.from(folder).toString('latin1');
    text = text.replaceAll(old, `/${'x'.repeat(old.length - 1)}`);
  }
  if (text.includes(Buffer.from(homedir()).toString('latin1'))) throw new Error('A folder of this computer is still in the program.');
  return Buffer.from(text, 'latin1');
}

const tools = new Tools({ home, tell: () => {} });
try {
  const names = readdirSync(here).filter((name) => /\.(ino|h|cpp)$/.test(name));
  const result = await tools.build(new Map(names.map((name) => [name, readFileSync(join(here, name), 'utf8')])), 'arduino:avr:uno', { debug: true });
  if (!result.ok || !result.debug) throw new Error(`The build failed: ${JSON.stringify(result)}`);
  writeFileSync(join(here, 'debug.elf'), without(readFileSync(join(foldersOf(home).debug, 'sketch.ino.elf')), [realpathSync(join(source, 'packages')), source]));
} finally {
  tools.close();
  rmSync(home, { recursive: true, force: true });
}
