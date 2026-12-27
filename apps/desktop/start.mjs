// Starts Anu from the source folder, after build.mjs.
import { spawn, spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import electron from 'electron';

// Ubuntu 24.04 and newer stop unknown programs from building a sandbox. The installed Anu has its own permission,
// but Electron in node_modules does not. We never start without the sandbox, so say how to allow it.
if (process.platform === 'linux') {
  const helper = join(dirname(electron), 'chrome-sandbox');
  const { uid, mode } = statSync(helper);
  const allowed = uid === 0 && (mode & 0o4000) !== 0;
  if (!allowed && spawnSync('unshare', ['--user', '--map-root-user', '--net', 'true']).status !== 0) {
    console.error(`
Ubuntu does not let Anu build its safety sandbox yet. Allow it once with:

  sudo chown root:root '${helper}' && sudo chmod 4755 '${helper}'

Then run the same command again. The installed .deb does not need this.
`);
    process.exit(1);
  }
}
spawn(electron, [import.meta.dirname, ...process.argv.slice(2)], { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1));
