// The development page. `?sim=fake` uses the simple stand-in that the tests use.
import { MAIN_SKETCH } from '@anu/document';
import { EXAMPLES } from '../src/app/examples.ts';
import type { KnownPrograms } from '../src/browser-code.ts';
import { browserHost, type BrowserHost } from '../src/browser-host.ts';
import { startUi } from '../src/index.ts';
import type { DebugInfo } from '@anu/contract';
import debugInfo from '../../sim/test/programs/debug.json?raw';
import debugHex from '../../sim/test/programs/debug.hex?raw';
import debugCode from '../../sim/test/programs/debug.ino?raw';

declare global {
  interface Window {
    /** For the browser tests, which cannot close a real window. */
    anuHost: BrowserHost;
  }
}

/** By their file, such as `../test/programs/uno-blink.hex`. */
const BUILT = import.meta.glob<string>('../test/programs/*.hex', { query: '?raw', import: 'default', eager: true });
/**
 * A browser cannot build. The programs of the examples were built beforehand, so the real simulator can run those as
 * they are. One more sketch, that of the simulator's debugger tests, was built for debugging too.
 */
const builtBefore: KnownPrograms = (sketch, board, debug) => {
  if (board !== 'arduino:avr:uno' || Object.keys(sketch).length !== 1) return null;
  if (debug) return sketch[MAIN_SKETCH] === debugCode ? { hex: debugHex, debug: JSON.parse(debugInfo) as DebugInfo } : null;
  const example = EXAMPLES.find((x) => x.code !== undefined && x.code === sketch[MAIN_SKETCH]);
  return (example && BUILT[`../test/programs/${example.id}.hex`]) ?? null;
};

const fake = new URLSearchParams(location.search).get('sim') === 'fake';
window.anuHost = browserHost(
  () =>
    fake
      ? new Worker(new URL('../test/fake-worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./sim-worker.ts', import.meta.url), { type: 'module' }),
  // The stand-in simulator acts a program out instead of running it.
  fake ? undefined : builtBefore,
);
startUi(document.querySelector<HTMLElement>('#anu')!, window.anuHost);
