// The simulator's own process. If it crashes or hangs, the window and the project are not touched.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '@anu/sim';

/** The boot programs and MicroPython of the virtual boards. build.mjs puts them here. The simulator asks for them by names of its own. */
const asset = (name: string): Promise<Uint8Array> => (/^[\w-]+(\.[\w-]+)+$/.test(name) ? readFile(join(__dirname, 'sim-assets', name)) : Promise.reject(new Error('There is no such file.')));

process.parentPort.on('message', (event) => {
  if (event.data === 'ping') return process.parentPort.postMessage('pong');
  const port = event.ports[0];
  if (!port) return;
  const receive = serve((message) => port.postMessage(message), asset);
  port.on('message', ({ data }) => receive(data));
  port.start();
});
