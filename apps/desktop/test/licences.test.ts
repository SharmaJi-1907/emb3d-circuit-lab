import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { licenceOf, licencesText } from '../licences.mjs';

const real = (name: string): string => fileURLToPath(new URL(`../../../node_modules/${name}`, import.meta.url));

describe('the licences of the bundled packages', () => {
  let folder: string;
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'anu-licence-'))));
  afterEach(() => rm(folder, { recursive: true, force: true }));

  /** A made-up package with this name and licence. */
  async function made(name: string, license: string | undefined, files: Record<string, string> = { LICENSE: 'the words' }): Promise<string> {
    const at = join(folder, String(Math.random()).slice(2));
    await mkdir(at);
    for (const [file, text] of Object.entries({ ...files, 'package.json': JSON.stringify({ name, version: '1.0.0', license }) })) await writeFile(join(at, file), text);
    return at;
  }

  it('takes an allowed licence with its text', async () => {
    expect(licenceOf(await made('small', 'MIT'))).toBe('small 1.0.0 (MIT)\n\nthe words\n');
  });

  it.each([
    ['another package with the same choice', 'other', 'Apache-2.0 OR MIT'],
    ['another package with zlib', 'other', '(MIT AND Zlib)'],
    ['zlib alone', 'other', 'Zlib'],
    ['esp-flasher-stub with a changed licence', 'esp-flasher-stub', 'Apache-2.0 OR GPL-2.0-only'],
    ['esp-flasher-stub with the licence of pako', 'esp-flasher-stub', '(MIT AND Zlib)'],
    ['pako with a changed licence', 'pako', '(MIT AND BSD-4-Clause)'],
    ['a name that every object has', 'constructor', 'SSPL-1.0'],
    ['no licence at all', 'other', undefined],
  ])('stops the build for %s', async (_, name, license) => {
    const at = await made(name, license);
    expect(() => licenceOf(at)).toThrow(`Look at the licence of ${name} first`);
  });

  it('stops the build when an allowed licence has no text', async () => {
    const at = await made('small', 'MIT', {});
    expect(() => licenceOf(at)).toThrow('no licence file');
  });

  it('gives every text of the two packages that somebody has looked at', () => {
    const stub = licenceOf(real('esp-flasher-stub'));
    expect(stub).toContain('Apache License');
    expect(stub).toContain('MIT License');
    expect(stub).toContain('Espressif Systems');
    const pako = licenceOf(real('pako'));
    expect(pako).toContain('(The MIT License)');
    expect(pako).toContain('Jean-loup Gailly and Mark Adler');
    expect(pako).toContain('3. This notice may not be removed or altered from any source distribution.');
    expect(pako).not.toContain('require(');
    expect(licencesText([real('pako'), real('esptool-js')], ['and more'])).toMatch(/esptool-js .*\(Apache-2\.0\)[\s\S]*pako [\s\S]*and more$/);
  });

  it('stops the build when the zlib notice is no longer where it was', async () => {
    const at = await made('pako', '(MIT AND Zlib)');
    await mkdir(join(at, 'lib', 'zlib'), { recursive: true });
    await writeFile(join(at, 'lib', 'zlib', 'deflate.js'), '// something else\ncode();\n');
    expect(() => licenceOf(at)).toThrow('no longer there');
  });
});
