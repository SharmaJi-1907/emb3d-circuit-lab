// Builds the .hex of every sketch in this folder:
//   node packages/sim/test/programs/modules/build.ts
// It needs arduino-cli and the arduino:avr pack. The pack is only read, through a link, from ~/.arduino15 or from the
// folder that ANU_TEST_ARDUINO_DATA names.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Tools } from '../../../../build/src/index.ts';

const here = import.meta.dirname;
const home = mkdtempSync(join(tmpdir(), 'anu-modules-'));
mkdirSync(join(home, 'data'));
symlinkSync(join(process.env.ANU_TEST_ARDUINO_DATA ?? join(homedir(), '.arduino15'), 'packages'), join(home, 'data', 'packages'));
const tools = new Tools({ home, tell: () => {} });
try {
  for (const file of readdirSync(here).filter((name) => name.endsWith('.ino'))) {
    const result = await tools.build(new Map([['sketch.ino', readFileSync(join(here, file), 'utf8')]]), 'arduino:avr:uno');
    if (!result.ok || !result.hex) throw new Error(`${file} does not build: ${JSON.stringify(result, null, 1)}`);
    writeFileSync(join(here, file.replace('.ino', '.hex')), result.hex);
  }
} finally {
  tools.close();
  rmSync(home, { recursive: true, force: true });
}
