// Gives the window what the contract promises, through the preload script's bridge.
import type { CodeTools, FromSim, Host, SimLink } from '@anu/contract';
import type { Bridge, SimNews } from '../src/bridge.ts';

declare global {
  interface Window {
    readonly anuBridge: Bridge;
  }
}

function connect(bridge: Bridge): SimLink {
  let port: MessagePort | undefined;
  return {
    send: (message) => port?.postMessage(message),
    listen(on) {
      window.addEventListener('message', (event: MessageEvent<SimNews>) => {
        if (event.source !== window || typeof event.data !== 'object') return;
        if (event.data.anu === 'sim-down') {
          port?.close();
          port = undefined;
          on.down(event.data.text);
        } else if (event.data.anu === 'sim-up') {
          port?.close();
          port = event.ports[0]!;
          port.onmessage = ({ data }: MessageEvent<FromSim>) => on.message(data);
          on.up();
        }
      });
      bridge.ready();
    },
  };
}

/** Electron puts its own words before the reason; the user needs only the reason. */
const plainly = <T>(answer: Promise<T>): Promise<T> =>
  answer.catch((error: unknown) => {
    throw new Error(String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[\w:]+': (\w*Error: )?/, ''));
  });

/** The code tools of the main process, with errors in plain words. */
function codeOf(bridge: Bridge): CodeTools {
  const calls = Object.fromEntries(
    Object.entries(bridge.code).map(([name, call]) => [name, (...args: unknown[]) => plainly((call as (...a: unknown[]) => Promise<unknown>)(...args))]),
  ) as unknown as Omit<CodeTools, 'listen'>;
  return { ...calls, listen: (on) => bridge.onCode(on) };
}

export function desktopHost(bridge: Bridge): Host {
  return {
    sim: connect(bridge),
    code: codeOf(bridge),
    open: () => plainly(bridge.open()),
    save: (files, options) => plainly(bridge.save(files, options)),
    showing: (project) => plainly(bridge.showing(project)),
    autosave: (files, ticket) => plainly(bridge.autosave(files, ticket)),
    recover: () => plainly(bridge.recover()),
    forget: (ticket) => plainly(bridge.forget(ticket)),
    onClose: (ask) => bridge.onClosing(() => void ask().then((mayClose) => bridge.answerClosing(mayClose))),
  };
}
