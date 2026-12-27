// Builds dist/: main.cjs, preload.cjs, sim.cjs and window/. Everything is bundled, so the installer needs no node_modules.
// licences.txt has the licence of each package that was bundled: see licences.mjs.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { licencesText } from './licences.mjs';

/** Files of others that the virtual boards run: MicroPython and the chips' own boot programs. Their licences are in the same folder. */
const SIM_ASSETS = '../../packages/sim/assets';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

/** The folders of the outside packages whose code is in the bundles. */
const bundled = new Set();
const noteLicences = {
  name: 'note-licences',
  generateBundle(_, files) {
    for (const file of Object.values(files))
      for (const id of Object.keys(file.modules ?? {})) {
        const found = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id);
        if (found) bundled.add(found[1]);
      }
  },
};

const shared = { configFile: false, logLevel: 'warn', plugins: [noteLicences] };
rmSync(at('dist'), { recursive: true, force: true });

const node = (name) =>
  build({
    ...shared,
    root: at('.'),
    resolve: { conditions: ['node'], mainFields: ['module', 'main'] },
    build: {
      outDir: at('dist'),
      emptyOutDir: false,
      target: 'node24',
      minify: true,
      lib: { entry: at(`src/${name}.ts`), formats: ['cjs'], fileName: () => `${name}.cjs` },
      rollupOptions: { external: ['electron', ...builtinModules, /^node:/] },
    },
  });

await Promise.all([
  ...['main', 'preload', 'sim'].map(node),
  build({ ...shared, root: at('window'), base: './', build: { outDir: at('dist/window'), emptyOutDir: false, target: 'chrome140', modulePreload: { polyfill: false }, assetsInlineLimit: 0 } }),
]);
cpSync(at(SIM_ASSETS), at('dist/sim-assets'), { recursive: true, filter: (path) => !path.endsWith('LICENCES.txt') });
writeFileSync(at('dist/licences.txt'), licencesText(bundled, [readFileSync(at(`${SIM_ASSETS}/LICENCES.txt`), 'utf8')]));
