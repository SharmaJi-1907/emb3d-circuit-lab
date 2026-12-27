// Starting arduino-cli. Always with a list of arguments and never through a shell, always with Anu's own folders,
// and without the internet unless the user asked for something that needs it.
import { spawn } from 'node:child_process';
import { closeSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { access, constants, stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join, sep } from 'node:path';
import { fetchedLists } from './catalogue.ts';

/** Where Anu keeps everything arduino-cli reads and writes. Nothing of it lies in the user's own Arduino folders. */
export interface Folders {
  readonly home: string;
  /** Our own copy of arduino-cli, when `getTools` fetched one. */
  readonly program: string;
  /** Board packs and the lists of packs and libraries. */
  readonly data: string;
  readonly downloads: string;
  /** Libraries the user installed through Anu. */
  readonly user: string;
  readonly cache: string;
  /** Never made: arduino-cli would read a settings file from here, and there is none. */
  readonly config: string;
  /** The code being built, written anew for every build. */
  readonly sketch: string;
  readonly out: string;
  /** What a build for debugging makes. Kept apart, so that it is never the program that is uploaded. */
  readonly debug: string;
}

export function foldersOf(home: string, platform: NodeJS.Platform = process.platform): Folders {
  return {
    home,
    program: join(home, 'bin', platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli'),
    data: join(home, 'data'),
    downloads: join(home, 'downloads'),
    user: join(home, 'user'),
    cache: join(home, 'cache'),
    config: join(home, 'config'),
    sketch: join(home, 'build', 'sketch'),
    out: join(home, 'build', 'out'),
    debug: join(home, 'build', 'debug'),
  };
}

async function runnable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Our own copy first, then the one the user installed. A folder on the PATH that is not a full path is skipped: it would mean "wherever Anu was started". */
export async function findCli(folders: Folders, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Promise<string | undefined> {
  if (await runnable(folders.program)) return folders.program;
  const name = platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
  for (const folder of (env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(folder)) continue;
    const path = join(folder, name);
    if (await runnable(path)) return path;
  }
  return undefined;
}

/** A place on this computer where nothing answers. arduino-cli is told to reach the internet through it, so it cannot. */
const NOWHERE = 'http://127.0.0.1:9';

/** The settings for one run. Whatever the user has set for their own arduino-cli is taken out, so it cannot move our folders. */
export function envFor(folders: Folders, online: boolean, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const ours: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || /^ARDUINO_/i.test(key)) continue;
    if (!online && /^(https?|all|no)_proxy$/i.test(key)) continue;
    ours[key] = value;
  }
  const lists = fetchedLists(folders.data);
  return {
    ...ours,
    // With a space between them: with a comma arduino-cli 1.5.1 leaves one out and says nothing.
    ...(lists.length ? { ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: lists.join(' ') } : {}),
    ARDUINO_DIRECTORIES_DATA: folders.data,
    ARDUINO_DIRECTORIES_DOWNLOADS: folders.downloads,
    ARDUINO_DIRECTORIES_USER: folders.user,
    ARDUINO_BUILD_CACHE_PATH: folders.cache,
    // It would otherwise ask Arduino's server whether a newer arduino-cli exists.
    ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
    // The hints read the compiler's English words.
    ARDUINO_LOCALE: 'en',
    LC_ALL: 'C',
    LANG: 'C',
    ...(online ? {} : { ARDUINO_NETWORK_PROXY: NOWHERE }),
  };
}

export interface Ended {
  /** Null when it was killed or could not start. */
  readonly code: number | null;
  readonly out: string;
  readonly err: string;
  readonly stopped: boolean;
  /** Set when it could not be started at all, or wrote more than we keep. */
  readonly failed?: string;
}

export interface Running {
  readonly done: Promise<Ended>;
  /** Ends it and everything it started. */
  stop(): void;
  write(text: string): void;
}

export interface RunOptions {
  /** Only for something the user asked to fetch. */
  readonly online?: boolean;
  /** Called for each piece of output as it comes, instead of keeping it. */
  readonly onOut?: (text: string) => void;
  readonly onErr?: (text: string) => void;
  /** Keep the input open, to write to it. */
  readonly input?: boolean;
  /**
   * For an upload: it cannot be stopped, and it goes on to its end even when Anu itself is closed or crashes. So its
   * output goes to this file and not to Anu, and is read when it has ended.
   */
  readonly leaveAlone?: string;
}

const MAX_OUTPUT = 96 * 1024 * 1024;
const KILL_AFTER_MS = 1500;
/** How much of an upload's output is kept: the end, where the reason for a failure stands. */
const MAX_LOG = 64 * 1024;

export type Start = (program: string, args: readonly string[], env: Record<string, string>, options: RunOptions) => Running;

/**
 * Every process of a session, read from /proc. arduino-cli gives each compiler it starts a process group of its own,
 * so ending arduino-cli's group does not reach them. They all stay in its session, though, and we start arduino-cli
 * as the leader of a new one.
 */
function inSession(session: number): number[] {
  try {
    return readdirSync('/proc').flatMap((name) => {
      if (!/^\d+$/.test(name)) return [];
      try {
        const stat = readFileSync(`/proc/${name}/stat`, 'latin1');
        // The program's name stands in brackets and may hold anything, so the fields are counted from the last bracket.
        const [state, , , itsSession] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
        return Number(itsSession) === session && state !== 'Z' ? [Number(name)] : [];
      } catch {
        return []; // it ended while we looked
      }
    });
  } catch {
    return []; // no /proc on this system
  }
}

/** Ends a process and every process it started. */
function endTree(pid: number, signal: 'SIGTERM' | 'SIGKILL'): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
    return;
  }
  // The group as well: on a system without /proc it is all we can reach.
  for (const target of [-pid, ...inSession(pid)]) {
    try {
      process.kill(target, signal);
    } catch {
      // It had already ended.
    }
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const start: Start = (program, args, env, options) => {
  // Its own session, so that the compilers it starts can be found and ended with it.
  const log = options.leaveAlone === undefined ? undefined : openSync(options.leaveAlone, 'w', 0o600);
  const child = spawn(program, [...args], { env, detached: true, windowsHide: true, stdio: log === undefined ? [options.input ? 'pipe' : 'ignore', 'pipe', 'pipe'] : ['ignore', log, log] });
  if (log !== undefined) closeSync(log);
  let stopped = false;
  let failed: string | undefined;
  let kept = 0;
  const chunks = { out: [] as string[], err: [] as string[] };
  const take = (which: 'out' | 'err', on: ((text: string) => void) | undefined) => (text: string) => {
    if (on) return on(text);
    kept += text.length;
    if (kept > MAX_OUTPUT) {
      failed ??= 'arduino-cli wrote more than Anu can read.';
      stopped = true;
      if (child.pid !== undefined) endTree(child.pid, 'SIGKILL');
    } else chunks[which].push(text);
  };
  child.stdout?.setEncoding('utf8').on('data', take('out', options.onOut));
  child.stderr?.setEncoding('utf8').on('data', take('err', options.onErr));
  child.stdin?.on('error', () => {});
  let killer: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<Ended>((resolve) => {
    child.once('error', (error) => {
      clearTimeout(killer);
      resolve({ code: null, out: '', err: '', stopped, failed: `arduino-cli could not be started (${(error as NodeJS.ErrnoException).code ?? 'unknown'}).` });
    });
    child.once('close', async (code) => {
      clearTimeout(killer);
      // arduino-cli is gone, but a compiler may still be working. Nobody waits for its result any more.
      for (let tries = 0; stopped && child.pid !== undefined && tries < 60 && inSession(child.pid).length > 0; tries++) {
        endTree(child.pid, 'SIGKILL');
        await sleep(50);
      }
      let out = chunks.out.join('');
      if (options.leaveAlone !== undefined) {
        try {
          out = readFileSync(options.leaveAlone, 'utf8').slice(-MAX_LOG);
        } catch {
          out = '';
        }
      }
      resolve({ code, out, err: chunks.err.join(''), stopped, ...(failed === undefined ? {} : { failed }) });
    });
  });
  if (options.leaveAlone !== undefined) child.unref();
  return {
    done,
    stop() {
      if (options.leaveAlone !== undefined || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
      stopped = true;
      const pid = child.pid;
      endTree(pid, 'SIGTERM');
      killer ??= setTimeout(() => endTree(pid, 'SIGKILL'), KILL_AFTER_MS);
    },
    write(text) {
      child.stdin?.write(text);
    },
  };
};

export class Cli {
  readonly folders: Folders;
  private readonly find: () => Promise<string | undefined>;
  private readonly start: Start;
  private readonly live = new Set<Running>();

  constructor(folders: Folders, options: { find?: () => Promise<string | undefined>; start?: Start } = {}) {
    this.folders = folders;
    this.find = options.find ?? (() => findCli(folders));
    this.start = options.start ?? start;
  }

  /** Undefined when arduino-cli is not on this computer. */
  path(): Promise<string | undefined> {
    return this.find();
  }

  /** Answers undefined when there is no arduino-cli. */
  async run(args: readonly string[], options: RunOptions = {}): Promise<Running | undefined> {
    const program = await this.find();
    if (program === undefined) return undefined;
    const running = this.start(program, ['--config-dir', this.folders.config, ...args], envFor(this.folders, options.online === true), options);
    if (options.leaveAlone === undefined) {
      this.live.add(running);
      void running.done.then(() => this.live.delete(running));
    }
    return running;
  }

  /** For a command that answers with JSON. */
  async json(args: readonly string[], options: RunOptions = {}): Promise<{ ended: Ended; json: Record<string, unknown> | undefined } | undefined> {
    const running = await this.run([...args.slice(0, 1), '--json', ...args.slice(1)], options);
    if (!running) return undefined;
    const ended = await running.done;
    return { ended, json: readJson(ended.out) };
  }

  /** When Anu closes. An upload is not among them. */
  stopAll(): void {
    for (const running of this.live) running.stop();
  }
}

export function readJson(text: string): Record<string, unknown> | undefined {
  try {
    const json: unknown = JSON.parse(text);
    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Makes texts free of real paths: the window, and whoever looks over the user's shoulder, need not know where things are or what the user is called. */
export function hider(folders: Folders, more: readonly (readonly [path: string, name: string])[] = []): (text: string) => string {
  const home = process.env.HOME ?? process.env.USERPROFILE;
  const places: (readonly [string, string])[] = [
    [`${folders.sketch}${sep}`, ''],
    [folders.sketch, 'sketch'],
    [folders.out, 'build'],
    [folders.debug, 'build'],
    [join(folders.user, 'libraries'), 'libraries'],
    [folders.data, 'packs'],
    [folders.home, 'anu'],
    ...more,
    ...(home && home.length > 1 ? [[home, '~'] as const] : []),
  ];
  // The longest first, so that a folder inside another is named and not its parent.
  places.sort((p, q) => q[0].length - p[0].length);
  return (text) => {
    let clean = text;
    for (const [path, name] of places) {
      if (!path) continue;
      clean = clean.split(path).join(name);
      // Windows writes the same folder both ways.
      if (path.includes('\\')) clean = clean.split(path.replaceAll('\\', '/')).join(name);
    }
    return clean;
  };
}
