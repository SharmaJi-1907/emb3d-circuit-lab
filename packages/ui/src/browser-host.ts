// A host for a normal browser, for development and tests: the simulator runs in a Web Worker and projects are kept in
// the browser's own storage. The desktop app has its own host with real folders.
import type { FromSim, Host, OpenedProject, ProjectFiles, SaveResult, SimLink, ToSim } from '@anu/contract';
import { ask, askOne, askText } from './app/dialogs.ts';
import { browserCode, type BrowserCode, type KnownPrograms } from './browser-code.ts';

const PROJECT = 'anu:project:';
const AUTOSAVE = 'anu:autosave:';
const NEVER_SAVED = '(never saved)';
const RESTART_AFTER = 500;

export interface BrowserHost extends Host {
  readonly code: BrowserCode;
  /** Asks what a real window asks before it closes. */
  requestClose(): Promise<boolean>;
}

/** Runs the simulator in a worker and starts a new one when it stops. */
function workerLink(make: () => Worker): SimLink {
  let worker: Worker | null = null;
  return {
    send: (message: ToSim) => worker?.postMessage(message),
    listen: (on) => {
      const start = (): void => {
        const current = make();
        worker = current;
        current.onmessage = (e: MessageEvent<FromSim>) => on.message(e.data);
        current.onerror = (e) => {
          e.preventDefault();
          current.terminate();
          worker = null;
          on.down('The simulator stopped. Starting it again…');
          setTimeout(start, RESTART_AFTER);
        };
        on.up();
      };
      start();
    },
  };
}

const read = (key: string): ProjectFiles | undefined => {
  const text = localStorage.getItem(key);
  return text === null ? undefined : (JSON.parse(text) as ProjectFiles);
};

export function browserHost(makeWorker: () => Worker, programs?: KnownPrograms): BrowserHost {
  let mayClose: () => Promise<boolean> = () => Promise.resolve(true);
  /** What we last read or wrote, to notice when another tab changed it. */
  const known = new Map<string, string>();
  const names = (): string[] =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PROJECT))
      .map((key) => key.slice(PROJECT.length))
      .sort();

  return {
    sim: workerLink(makeWorker),
    code: browserCode(programs),
    async open(): Promise<OpenedProject | null> {
      const folder = await askOne('Open a project', names(), 'No project has been saved in this browser yet.');
      const files = folder === null ? undefined : read(PROJECT + folder);
      if (folder === null || !files) return null;
      known.set(folder, JSON.stringify(files));
      const recovered = read(AUTOSAVE + folder);
      return { ticket: folder, folder, files, ...(recovered ? { recovered } : {}) };
    },
    async save(files, { ticket, as, force, name }): Promise<SaveResult> {
      let folder = as ? undefined : ticket;
      if (folder === undefined) {
        folder = (await askText('Save project', 'Name', name, 'Save')) ?? undefined;
        if (folder === undefined) return { ok: false, reason: 'cancelled', text: '' };
        const taken = folder !== ticket && localStorage.getItem(PROJECT + folder) !== null;
        const replace = taken && (await ask('Replace it?', `There is already a project called “${folder}”.`, [{ id: 'no', label: 'Cancel' }, { id: 'yes', label: 'Replace', look: 'danger' }]));
        if (taken && replace !== 'yes') return { ok: false, reason: 'cancelled', text: '' };
      } else if (!force && localStorage.getItem(PROJECT + folder) !== known.get(folder)) {
        return { ok: false, reason: 'changed-on-disk', text: 'Another tab changed this project.' };
      }
      const text = JSON.stringify(files);
      try {
        localStorage.setItem(PROJECT + folder, text);
      } catch {
        return { ok: false, reason: 'failed', text: 'The browser has no room left for this project.' };
      }
      known.set(folder, text);
      return { ok: true, ticket: folder, folder };
    },
    // Nothing is built on this computer from a browser, so nothing is asked.
    async showing() {},
    async autosave(files, ticket = NEVER_SAVED) {
      localStorage.setItem(AUTOSAVE + ticket, JSON.stringify(files));
    },
    async recover() {
      return read(AUTOSAVE + NEVER_SAVED) ?? null;
    },
    async forget(ticket = NEVER_SAVED) {
      localStorage.removeItem(AUTOSAVE + ticket);
    },
    onClose(ask) {
      mayClose = ask;
    },
    requestClose: () => mayClose(),
  };
}
