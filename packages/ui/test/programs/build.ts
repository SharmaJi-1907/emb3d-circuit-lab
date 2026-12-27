// Builds the Arduino program of every example, for the tests and for the browser version:
//   node packages/ui/test/programs/build.ts
// It needs arduino-cli and the arduino:avr pack. The pack is only read, through a link, from ~/.arduino15 or from the
// folder that ANU_TEST_ARDUINO_DATA names. No library is there to be used: the examples do not need any.
// built-from.json holds a fingerprint of the code that each .hex was built from, and a test compares them. A program
// that has not changed is not built again.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Tools } from '../../../build/src/index.ts';
import { EXAMPLES } from '../../src/app/examples.ts';

const here = import.meta.dirname;
const list = join(here, 'built-from.json');
const before = JSON.parse(readFileSync(list, 'utf8')) as Record<string, string>;
const builtFrom: Record<string, string> = {};
const home = mkdtempSync(join(tmpdir(), 'anu-examples-'));
mkdirSync(join(home, 'data'));
symlinkSync(join(process.env.ANU_TEST_ARDUINO_DATA ?? join(homedir(), '.arduino15'), 'packages'), join(home, 'data', 'packages'));
const tools = new Tools({ home, tell: () => {} });
try {
  for (const { id, code, file } of EXAMPLES) {
    if (code === undefined || file !== undefined) continue;
    const hex = join(here, `${id}.hex`);
    builtFrom[id] = createHash('sha256').update(code).digest('hex');
    if (before[id] === builtFrom[id] && existsSync(hex)) continue;
    const result = await tools.build(new Map([['sketch.ino', code]]), 'arduino:avr:uno');
    if (!result.ok || !result.hex) throw new Error(`${id} does not build: ${JSON.stringify(result, null, 1)}`);
    writeFileSync(hex, result.hex);
    console.log(`${id}: built`);
  }
  writeFileSync(list, `${JSON.stringify(builtFrom, null, 2)}\n`);
} finally {
  tools.close();
  rmSync(home, { recursive: true, force: true });
}
