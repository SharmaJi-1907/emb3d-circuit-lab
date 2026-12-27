// Board packs and libraries: what there is, what is installed, installing and removing.
// Listing never uses the internet. Installing does, and only happens because the user asked.
import { readFile, readdir, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import type { BoardId, CodeEvent, Library, Outcome, Pack } from '@anu/contract';
import { NO_TOOLS } from './build.ts';
import { KNOWN, knownPack, listFile } from './catalogue.ts';
import { hider, type Cli, type Ended } from './cli.ts';
import type { Kind, Work } from './work.ts';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);

const PACK = /^[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
export const isPackId = (id: unknown): id is string => typeof id === 'string' && id.length <= 100 && PACK.test(id);
// The rule Arduino sets for library names: letters, digits, spaces, underscores, dots and dashes, starting with a letter or digit.
const LIBRARY = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,98}[A-Za-z0-9._-]$|^[A-Za-z0-9]$/;
export const isLibraryName = (name: unknown): name is string => typeof name === 'string' && LIBRARY.test(name);
// eslint-disable-next-line no-control-regex
export const isSearch = (search: unknown): search is string => typeof search === 'string' && search.length <= 100 && !/[\u0000-\u001f\u007f]/.test(search);

const MAX_FOUND = 100;
/** How much bigger than the size the user has seen a download may be before they are asked again. */
const MAY_GROW = 1.1;
const megabytes = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`;
const NO_LIST = 'The list of libraries is not on this computer yet. Download the build tools first: that fetches the list too.';

/** Which of a tool's files this computer would get. */
const HOSTS: Readonly<Record<string, RegExp>> = { 'linux-x64': /^x86_64-.*linux-gnu$/, 'linux-arm64': /^(aarch64|arm64)-linux-gnu/, 'win32-x64': /^(x86_64|i686)-mingw32$/ };

/** A download line of arduino-cli: "avr-gcc@7.3.0 12.3 MiB / 34.7 MiB   35.4%". */
export function progressOf(line: string): CodeEvent | undefined {
  const clean = line.trim();
  if (!clean) return undefined;
  const found = /^(.*?)\s+[\d.]+ ?[KMGT]?i?B \/ [\d.]+ ?[KMGT]?i?B\s+([\d.]+)%$/.exec(clean);
  if (found) return { type: 'progress', text: found[1]!, share: Math.min(1, Number(found[2]) / 100) };
  return { type: 'progress', text: clean, share: null };
}

export class Packs {
  private readonly cli: Cli;
  private readonly work: Work;
  private readonly tell: (event: CodeEvent) => void;
  private readonly hide: (text: string) => string;
  private readonly host: string;
  private readonly indexes = new Map<string, { readonly stamp: string; readonly json: Json }>();

  constructor(cli: Cli, work: Work, tell: (event: CodeEvent) => void, host = `${process.platform}-${process.arch}`) {
    this.cli = cli;
    this.work = work;
    this.tell = tell;
    this.hide = hider(cli.folders);
    this.host = host;
  }

  /** The list a pack is in, as it lies on this computer, read once for as long as the file stays the same. Without a pack: Arduino's. */
  private async packIndex(id = ''): Promise<Json | undefined> {
    const list = knownPack(id)?.list;
    const { data } = this.cli.folders;
    const path = list === undefined ? join(data, 'package_index.json') : listFile(data, list);
    try {
      const info = await stat(path);
      const stamp = `${info.mtimeMs} ${info.size}`;
      const kept = this.indexes.get(path);
      if (kept?.stamp === stamp) return kept.json;
      const json: unknown = JSON.parse(await readFile(path, 'utf8'));
      if (!isObject(json)) return undefined;
      this.indexes.set(path, { stamp, json });
      return json;
    } catch {
      return undefined;
    }
  }

  /** The bytes of a pack and of the tools it needs that are not here yet. Null when the list does not say. */
  private async downloadOf(id: string, version: string): Promise<number | null> {
    const pattern = HOSTS[this.host];
    const index = await this.packIndex(id);
    if (!pattern || !index) return null;
    const [packager, architecture] = id.split(':');
    const packages = list(index.packages);
    const platform = list(packages.find((p) => p.name === packager)?.platforms).find((p) => p.architecture === architecture && p.version === version);
    let total = Number(platform?.size);
    if (!platform || !Number.isSafeInteger(total)) return null;
    for (const need of list(platform.toolsDependencies)) {
      const here = join(this.cli.folders.data, 'packages', text(need.packager), 'tools', text(need.name), text(need.version));
      if (await stat(here).then((info) => info.isDirectory(), () => false)) continue;
      const tool = list(packages.find((p) => p.name === need.packager)?.tools).find((t) => t.name === need.name && t.version === need.version);
      const systems = list(tool?.systems);
      const file = systems.find((s) => pattern.test(text(s.host))) ?? systems.find((s) => s.host === 'all');
      const size = Number(file?.size);
      if (!file || !Number.isSafeInteger(size)) return null;
      total += size;
    }
    return total;
  }

  async packs(): Promise<readonly Pack[]> {
    const answer = await this.cli.json(['core', 'search']);
    const packs: Pack[] = [];
    for (const platform of list(answer?.json?.platforms)) {
      const id = text(platform.id);
      const newest = text(platform.latest_version);
      if (!isPackId(id) || !newest) continue;
      const installed = text(platform.installed_version) || null;
      const releases = isObject(platform.releases) ? platform.releases : {};
      const release = (version: string): Json => (isObject(releases[version]) ? (releases[version] as Json) : {});
      // The list names the boards of a pack that is not installed, but not their IDs. Those we only know for our own packs.
      // Our own come first: they have the names people use, and the options without which some boards cannot be built for.
      const ours = knownPack(id)?.boards ?? [];
      const others = installed ? list(release(installed).boards).flatMap((b) => (text(b.fqbn) && text(b.name) ? [{ id: text(b.fqbn) as BoardId, name: text(b.name) }] : [])) : [];
      const boards = [...ours, ...others.filter((b) => !ours.some((o) => o.id === b.id))];
      packs.push({ id, name: knownPack(id)?.name ?? (text(release(newest).name) || id), installed, newest, download: await this.downloadOf(id, newest), boards, ...this.wordsOn(id) });
    }
    for (const { id, name, newest, boards, sizes } of KNOWN) {
      if (!packs.some((p) => p.id === id)) packs.push({ id, name, newest, boards, installed: null, download: sizes[this.host] ?? null, ...this.wordsOn(id) });
    }
    const rank = (p: Pack): number => (KNOWN.findIndex((k) => k.id === p.id) + KNOWN.length + 1) % (KNOWN.length + 1);
    return packs.sort((p, q) => rank(p) - rank(q) || (p.name < q.name ? -1 : p.name > q.name ? 1 : 0));
  }

  /** Whose pack it is, and what to know before downloading it. */
  private wordsOn(id: string): Pick<Pack, 'maker' | 'note'> {
    const { maker, note } = knownPack(id) ?? {};
    return { ...(maker === undefined ? {} : { maker }), ...(note && (note.on === undefined || this.host.startsWith(`${note.on}-`)) ? { note: note.text } : {}) };
  }

  /** Runs one command whose output is lines for the user, and says how it went. */
  private async act(kind: Kind, steps: readonly (readonly string[])[], online: boolean): Promise<Outcome> {
    if ((await this.cli.path()) === undefined) return { ok: false, text: NO_TOOLS };
    const job = await this.work.begin(kind);
    if (typeof job === 'string') return { ok: false, text: job };
    try {
      for (const args of steps) {
        const lines: string[] = [];
        let rest = '';
        let last: string | undefined;
        const take = (piece: string): void => {
          // A download line is written again and again over itself.
          const parts = `${rest}${piece}`.split(/[\r\n]/);
          rest = parts.pop()!;
          for (const part of parts) {
            const event = progressOf(this.hide(part));
            if (!event || event.type !== 'progress') continue;
            if (event.share === null) lines.push(event.text);
            const key = `${event.text} ${event.share === null ? '' : Math.floor(event.share * 50)}`;
            if (key !== last) this.tell(event);
            last = key;
          }
        };
        const running = await this.cli.run(args, { online, onOut: take, onErr: take });
        if (!running) return { ok: false, text: NO_TOOLS };
        job.attach(running);
        const ended = await running.done;
        take('\n');
        if (ended.stopped || job.stopped) return { ok: false, text: 'Stopped. What was already downloaded is kept for the next try.' };
        const problem = problemOf(ended, lines);
        if (problem !== undefined) return { ok: false, text: problem };
      }
      return { ok: true };
    } finally {
      job.end();
    }
  }

  /** Fetches the lists of packs and libraries, and the small helpers arduino-cli needs for ports and the serial monitor. */
  refreshLists(): Promise<Outcome> {
    return this.act('fetch', [['core', 'update-index', '--no-color'], ['lib', 'update-index', '--no-color']], true);
  }

  async installPack(id: string): Promise<Outcome> {
    const find = async (): Promise<Pack | undefined> => (await this.packs()).find((p) => p.id === id);
    const agreed = isPackId(id) ? await find() : undefined;
    if (!agreed) return { ok: false, text: 'Anu does not know a pack with that name.' };
    const list = knownPack(id)?.list;
    // From the maker's own list: fetched now, and from then on arduino-cli is told of it in every command (see `envFor`).
    const refresh = ['core', 'update-index', '--no-color', ...(list === undefined ? [] : ['--additional-urls', list])];
    const listed = (await this.packIndex()) !== undefined && (await this.packIndex(id)) !== undefined;
    if (!listed) {
      const fetched = await this.act('fetch', [refresh], true);
      if (!fetched.ok) return fetched;
      // Until now only the size this version of Anu was made with could be shown. The list knows the real one.
      const real = (await find())?.download ?? null;
      if (agreed.download !== null && real !== null && real > agreed.download * MAY_GROW) {
        return { ok: false, text: `Nothing was installed yet: this pack is bigger now, ${megabytes(real)} to download and not ${megabytes(agreed.download)}. If that is all right, press Install again.` };
      }
    }
    // Scripts that a pack wants to run after installing are never run.
    return this.act('fetch', [['core', 'install', '--no-color', '--skip-post-install', '--', id]], true);
  }

  async removePack(id: string): Promise<Outcome> {
    if (!isPackId(id) || !(await this.packs()).some((p) => p.id === id && p.installed !== null)) return { ok: false, text: 'That pack is not installed.' };
    return this.act('change', [['core', 'uninstall', '--no-color', '--skip-pre-uninstall', '--', id]], false);
  }

  private async installed(): Promise<Library[]> {
    const answer = await this.cli.json(['lib', 'list']);
    return list(answer?.json?.installed_libraries).flatMap((item) => {
      const library = isObject(item.library) ? item.library : {};
      const name = text(library.name);
      // Only what the user installed through Anu: the libraries inside a board pack come and go with the pack.
      if (!name || library.location !== 'user') return [];
      const version = text(library.version);
      return [{ name, author: text(library.author), about: text(library.sentence), installed: version, newest: text(isObject(item.release) ? item.release.version : '') || version }];
    });
  }

  private get libraryIndex(): string {
    return join(this.cli.folders.data, 'library_index.json');
  }

  /** An empty text lists what is installed; anything else searches Arduino's list as it lies on this computer. */
  async libraries(search: string): Promise<readonly Library[]> {
    if (!isSearch(search)) throw new Error('That cannot be searched for.');
    const installed = await this.installed();
    const words = search.trim();
    if (!words) return installed;
    // arduino-cli fetches a list that is older than an hour before it searches, which fails without a network. The list here is
    // only fetched when the user asks for it, so its file is marked as new. Without the file, the search below says so.
    const now = new Date();
    await utimes(this.libraryIndex, now, now).catch(() => undefined);
    const answer = await this.cli.json(['lib', 'search', '--omit-releases-details', '--', words]);
    if (!answer) throw new Error(NO_TOOLS);
    if (!Array.isArray(answer.json?.libraries)) throw new Error(NO_LIST);
    const found: Library[] = [];
    for (const item of list(answer.json.libraries)) {
      const latest = isObject(item.latest) ? item.latest : {};
      const name = text(item.name);
      if (!name || !text(latest.version)) continue;
      found.push({ name, author: text(latest.author), about: text(latest.sentence), installed: installed.find((l) => l.name === name)?.installed ?? null, newest: text(latest.version) });
      if (found.length >= MAX_FOUND) break;
    }
    return found;
  }

  async installLibrary(name: string): Promise<Outcome> {
    if (!isLibraryName(name)) return { ok: false, text: 'That is not the name of a library.' };
    const listed = await stat(this.libraryIndex).then(() => true, () => false);
    return this.act('fetch', [...(listed ? [] : [['lib', 'update-index', '--no-color']]), ['lib', 'install', '--no-color', '--', name]], true);
  }

  async removeLibrary(name: string): Promise<Outcome> {
    if (!isLibraryName(name) || !(await this.installed()).some((l) => l.name === name)) return { ok: false, text: 'That library is not installed.' };
    return this.act('change', [['lib', 'uninstall', '--no-color', '--', name]], false);
  }

  /** The boards that say which USB numbers they have, from the boards.txt of every installed pack. */
  async usbBoards(): Promise<readonly UsbBoard[]> {
    const found: UsbBoard[] = [];
    const root = join(this.cli.folders.data, 'packages');
    const folders = (path: string): Promise<string[]> => readdir(path, { withFileTypes: true }).then((all) => all.filter((e) => e.isDirectory()).map((e) => e.name), () => []);
    for (const packager of await folders(root)) {
      for (const architecture of await folders(join(root, packager, 'hardware'))) {
        for (const version of await folders(join(root, packager, 'hardware', architecture))) {
          const boards = await readFile(join(root, packager, 'hardware', architecture, version, 'boards.txt'), 'utf8').catch(() => '');
          found.push(...usbBoardsIn(boards, `${packager}:${architecture}`));
        }
      }
    }
    return found;
  }
}

export interface UsbBoard {
  readonly vid: number;
  readonly pid: number;
  readonly board: BoardId;
  readonly name: string;
}

/** Reads lines such as `uno.vid.0=0x2341` and `uno.pid.0=0x0043`. */
export function usbBoardsIn(boardsTxt: string, pack: string): UsbBoard[] {
  const names = new Map<string, string>();
  const numbers = new Map<string, { vid?: number; pid?: number }>();
  for (const line of boardsTxt.split('\n')) {
    const found = /^([A-Za-z0-9_][A-Za-z0-9_-]*)\.(name|vid\.\d+|pid\.\d+)=(.*)$/.exec(line.trim());
    if (!found) continue;
    const [, board, key, value] = found as unknown as [string, string, string, string];
    if (key === 'name') names.set(board, value.trim());
    else {
      const number = Number.parseInt(value.trim(), 16);
      if (!Number.isSafeInteger(number) || number < 0 || number > 0xffff) continue;
      const [kind, n] = key.split('.') as ['vid' | 'pid', string];
      const pair = numbers.get(`${board} ${n}`) ?? {};
      pair[kind] = number;
      numbers.set(`${board} ${n}`, pair);
    }
  }
  const boards: UsbBoard[] = [];
  for (const [key, { vid, pid }] of numbers) {
    const board = key.split(' ')[0]!;
    if (vid !== undefined && pid !== undefined) boards.push({ vid, pid, board: `${pack}:${board}`, name: names.get(board) ?? board });
  }
  return boards;
}

/** arduino-cli does not always end with an error code when something went wrong, so its words are read too. */
function problemOf(ended: Ended, lines: readonly string[]): string | undefined {
  if (ended.failed !== undefined) return ended.failed;
  const bad = lines.findLast((line) => /^(Error|Invalid argument|Library .* is not installed)/.test(line));
  if (ended.code === 0 && bad === undefined) return undefined;
  const said = (bad ?? lines.at(-1) ?? '').slice(0, 600);
  if (/dial tcp|no such host|i\/o timeout|connection refused|network is unreachable|TLS handshake/i.test(said)) return 'The download failed. Check the internet connection and try again.';
  if (/no space left/i.test(said)) return 'The disk is full.';
  return said || 'arduino-cli could not do that, and did not say why.';
}
