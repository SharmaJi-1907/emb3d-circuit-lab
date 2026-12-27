// Builds debug.hex and debug.json from debug.ino, the way Anu builds a program for debugging:
//   node packages/sim/test/programs/build-debug.ts
// It needs arduino-cli and the arduino:avr pack. The pack is only read, through a link, from ~/.arduino15 or from the
// folder that ANU_TEST_ARDUINO_DATA names. Run it again whenever debug.ino or the way of building changes.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Tools } from '../../../build/src/index.ts';

const here = import.meta.dirname;
const source = process.env.ANU_TEST_ARDUINO_DATA ?? join(homedir(), '.arduino15');
const home = mkdtempSync(join(tmpdir(), 'anu-debug-'));
mkdirSync(join(home, 'data'));
symlinkSync(join(source, 'packages'), join(home, 'data', 'packages'));
const tools = new Tools({ home, tell: () => {} });
try {
  const result = await tools.build(new Map([['sketch.ino', readFileSync(join(here, 'debug.ino'), 'utf8')]]), 'arduino:avr:uno', { debug: true });
  if (!result.ok || !result.hex || !result.debug) throw new Error(`The build failed: ${JSON.stringify(result)}`);
  writeFileSync(join(here, 'debug.hex'), result.hex);
  writeFileSync(join(here, 'debug.json'), `${JSON.stringify(result.debug)}\n`);
} finally {
  tools.close();
  rmSync(home, { recursive: true, force: true });
}
