// Builds dist/: main.cjs, preload.cjs, sim.cjs and window/. Everything is bundled, so the installer needs no node_modules.
// licences.txt has the licence of each package that was bundled: they allow copying only together with that text.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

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
/** Licences that a GPL program may take in. Another one stops the build, so that a person looks at it. */
const ALLOWED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD'];
function licences() {
  const all = [...bundled].sort().map((folder) => {
    const { name, version, license } = JSON.parse(readFileSync(`${folder}/package.json`, 'utf8'));
    const file = readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry));
    if (!ALLOWED.includes(license) || !file) throw new Error(`Look at the licence of ${name} first: ${license}, ${file ?? 'no licence file'}.`);
    return `${name} ${version} (${license})\n\n${readFileSync(`${folder}/${file}`, 'utf8').trim()}\n`;
  });
  return `Anu contains these free packages. Their authors allow it on the terms below.\n\n${all.join(`\n${'-'.repeat(78)}\n\n`)}`;
}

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
writeFileSync(at('dist/licences.txt'), licences());
