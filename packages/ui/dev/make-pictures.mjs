// Draws the small 3D picture of every part once and writes them to src/models/pictures/<type>.webp. The app ships these
// files and never draws a picture itself. Run it again after a model, a part or a board has changed:
//
//   node packages/ui/dev/make-pictures.mjs
//
// It serves this package on a port of its own, opens dev/sheet.html?files in one hidden Chrome (Playwright), asks that page
// for one picture after the other, and takes away the files of parts that are no more. It fails when a picture is missing
// or is not clear at its rim (a shadow cut off in a straight line). The test in test/models.test.ts holds files and parts together.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const OUT = at('../src/models/pictures/');
/** How solid a dot on the rim may be, of 255. */
const CLEAR = 2;

// Nothing is watched: the files written here would make the page load again in the middle of the work.
const server = await createServer({ root: at('..'), configFile: at('../vite.config.ts'), logLevel: 'warn', server: { port: 3871, strictPort: false, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
let bytes = 0;
const poor = [];
try {
  const page = await browser.newPage();
  await page.goto(`${server.resolvedUrls.local[0]}dev/sheet.html?files`);
  await page.waitForFunction(() => 'anuPictures' in window);
  const types = await page.evaluate(() => window.anuPictures.types);
  mkdirSync(OUT, { recursive: true });
  for (const type of types) {
    const made = await page.evaluate((t) => window.anuPictures.draw(t), type);
    if (!made || made.edge > CLEAR) {
      poor.push(`${type}: ${made ? `rim ${made.edge} of 255` : 'no picture'}`);
      continue;
    }
    const file = Buffer.from(made.file.slice(made.file.indexOf(',') + 1), 'base64');
    bytes += file.length;
    writeFileSync(`${OUT}${type}.webp`, file);
  }
  const wanted = new Set(types.map((type) => `${type}.webp`));
  for (const name of readdirSync(OUT)) if (!wanted.has(name)) rmSync(`${OUT}${name}`);
  console.log(`${types.length - poor.length} pictures, ${Math.round(bytes / 1024)} kB`);
} finally {
  await browser.close();
  await server.close();
}
if (poor.length) {
  console.error(`Not made:\n${poor.join('\n')}`);
  process.exit(1);
}
