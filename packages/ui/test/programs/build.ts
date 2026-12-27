// Builds the program of every example with a board, for the tests and for the browser version:
//   node packages/ui/test/programs/build.ts
// It needs arduino-cli with the arduino:avr pack. Run it again whenever the code of an example changes:
// built-from.json holds a fingerprint of the code that each .hex was built from, and a test compares them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXAMPLES } from '../../src/app/examples.ts';

const here = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), 'anu-examples-'));
const builtFrom: Record<string, string> = {};
try {
  for (const example of EXAMPLES) {
    if (example.code === undefined) continue;
    const folder = join(work, example.id);
    mkdirSync(folder);
    writeFileSync(join(folder, `${example.id}.ino`), example.code);
    execFileSync('arduino-cli', ['compile', '--fqbn', 'arduino:avr:uno', '--output-dir', join(folder, 'out'), folder], { stdio: 'inherit' });
    copyFileSync(join(folder, 'out', `${example.id}.ino.hex`), join(here, `${example.id}.hex`));
    builtFrom[example.id] = createHash('sha256').update(example.code).digest('hex');
  }
  writeFileSync(join(here, 'built-from.json'), `${JSON.stringify(builtFrom, null, 2)}\n`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
