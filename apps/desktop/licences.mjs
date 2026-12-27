// The licences of the outside packages whose code goes into the app: they allow copying only together with that text.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Licences that a GPL program may take in. Another one stops the build, so that a person looks at it. */
const ALLOWED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD'];

/**
 * Packages with another licence that somebody has looked at: only these, and only while they say exactly this. Both
 * came with esptool-js on 2026-12-27.
 */
const LOOKED_AT = {
  // A choice of two licences that are both allowed above. Each has its own file.
  'esp-flasher-stub': { license: 'Apache-2.0 OR MIT', files: ['LICENSE-APACHE', 'LICENSE-MIT'] },
  // MIT, and for the parts taken from zlib the zlib licence, which the GPL allows too. That one stands only at the head of those files.
  pako: { license: '(MIT AND Zlib)', files: ['LICENSE'], head: 'lib/zlib/deflate.js' },
};

/** The lines of explanation a file begins with. */
function headOf(path) {
  const lines = readFileSync(path, 'utf8').split('\n');
  const from = lines.findIndex((line) => line.startsWith('//'));
  const to = lines.findIndex((line, i) => i > from && !line.startsWith('//'));
  const text = from < 0 ? '' : lines.slice(from, to < 0 ? undefined : to).map((line) => line.replace(/^\/\/ ?/, '')).join('\n');
  if (!text.includes('This notice may not be removed')) throw new Error(`The licence at the head of ${path} is no longer there.`);
  return text;
}

/** The licence texts of the package in this folder. Throws when nobody has looked at its licence yet. */
export function licenceOf(folder) {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const known = Object.hasOwn(LOOKED_AT, name) && LOOKED_AT[name].license === license ? LOOKED_AT[name] : undefined;
  const files = known?.files ?? readdirSync(folder).filter((entry) => /^licen[cs]e/i.test(entry)).slice(0, 1);
  if ((!known && !ALLOWED.includes(license)) || !files.length) throw new Error(`Look at the licence of ${name} first: ${license}, ${files[0] ?? 'no licence file'}.`);
  const texts = files.map((file) => readFileSync(join(folder, file), 'utf8').trim());
  if (known?.head) texts.push(headOf(join(folder, known.head)));
  return `${name} ${version} (${license})\n\n${texts.join('\n\n')}\n`;
}

/** All of them as one text. `more` is text of the same kind that is added as it is. */
export const licencesText = (folders, more) => `Anu contains these free packages. Their authors allow it on the terms below.\n\n${[...[...folders].sort().map(licenceOf), ...more].join(`\n${'-'.repeat(78)}\n\n`)}`;
