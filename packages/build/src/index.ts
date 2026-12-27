// The arduino-cli half of the contract's `CodeTools`: tools, building, packs and libraries.
import { stat } from 'node:fs/promises';
import type { BoardId, BuildResult, CodeEvent, Library, Outcome, Pack } from '@anu/contract';
import { Builder } from './build.ts';
import { Cli, envFor, findCli, foldersOf, readJson, start as startProcess, type Folders, type Start } from './cli.ts';
import { Packs, type UsbBoard } from './packs.ts';
import { fetchKnown, fetchTools, type Fetch, type KnownFile } from './tools.ts';
import { Work } from './work.ts';

export { isBoard, NO_TOOLS, sketchProblem } from './build.ts';
export { Cli, envFor, findCli, foldersOf, hider, start, type Ended, type Folders, type Running, type RunOptions, type Start } from './cli.ts';
export { KNOWN, type KnownPack } from './catalogue.ts';
export { canDebug, debugInfoOf, type DebugSource } from './debug.ts';
export { hintFor } from './hints.ts';
export { issuesOf, sizesOf } from './issues.ts';
export { isLibraryName, isPackId, isSearch, progressOf, usbBoardsIn, type UsbBoard } from './packs.ts';
export { RP2040, uf2Problem } from './uf2.ts';
export { checksumIn, CLI_VERSION, fetchTools, fileInTar, fileInZip, toolsDownload, type Fetch, type KnownFile, type Release } from './tools.ts';

/** Older ones do not give their errors as data. */
const OLDEST_MAJOR = 1;

export interface ToolsOptions {
  /** Anu's own folder for all of this, inside its data folder. */
  readonly home: string;
  readonly tell: (event: CodeEvent) => void;
  readonly start?: Start;
  readonly fetch?: Fetch;
  /** Where to look for arduino-cli, for tests. */
  readonly find?: (folders: Folders) => Promise<string | undefined>;
}

export class Tools {
  readonly cli: Cli;
  private readonly work = new Work();
  private readonly builder: Builder;
  private readonly lists: Packs;
  private readonly options: ToolsOptions;
  private readonly start: Start;
  private checked: { readonly key: string; readonly version: string | undefined } | undefined;

  constructor(options: ToolsOptions) {
    this.options = options;
    this.start = options.start ?? startProcess;
    const folders = foldersOf(options.home);
    this.cli = new Cli(folders, { find: async () => (await this.found())?.path, start: this.start });
    this.builder = new Builder(this.cli, this.work, options.tell);
    this.lists = new Packs(this.cli, this.work, options.tell);
  }

  private async versionOf(program: string): Promise<string | undefined> {
    const ended = await this.start(program, ['--config-dir', this.cli.folders.config, 'version', '--json'], envFor(this.cli.folders, false), {}).done;
    const version = readJson(ended.out)?.VersionString;
    return typeof version === 'string' && version.length <= 40 ? version : undefined;
  }

  /** The arduino-cli we use and its version. One that is too old, or does not run, counts as not there. */
  private async found(): Promise<{ path: string; version: string } | undefined> {
    const path = await (this.options.find ?? findCli)(this.cli.folders);
    if (path === undefined) return undefined;
    const info = await stat(path).catch(() => undefined);
    const key = `${path} ${info?.mtimeMs} ${info?.size}`;
    if (this.checked?.key !== key) this.checked = { key, version: await this.versionOf(path) };
    const { version } = this.checked;
    return version !== undefined && Number.parseInt(version, 10) >= OLDEST_MAJOR ? { path, version } : undefined;
  }

  async tools(): Promise<{ readonly version: string } | null> {
    const found = await this.found();
    return found ? { version: found.version } : null;
  }

  /** Fetches arduino-cli when it is missing, and then the lists of packs and libraries. Call it again to refresh the lists. */
  async getTools(): Promise<Outcome> {
    if (!(await this.found())) {
      const job = await this.work.begin('fetch');
      if (typeof job === 'string') return { ok: false, text: job };
      try {
        const outcome = await fetchTools({
          folders: this.cli.folders,
          signal: job.abort.signal,
          tell: this.options.tell,
          versionOf: (program) => this.versionOf(program),
          ...(this.options.fetch ? { fetch: this.options.fetch } : {}),
        });
        if (!outcome.ok) return outcome;
      } finally {
        job.end();
      }
    }
    return this.lists.refreshLists();
  }

  /** A file Anu knows by its checksum, or the reason why it could not be had. The user has agreed to its size. */
  async fetchFile(file: KnownFile): Promise<Uint8Array | string> {
    const job = await this.work.begin('fetch');
    if (typeof job === 'string') return job;
    try {
      return await fetchKnown(file, job.abort.signal, this.options.tell, this.options.fetch);
    } finally {
      job.end();
    }
  }

  build(sketch: ReadonlyMap<string, string>, board: BoardId, options: { readonly debug?: boolean } = {}): Promise<BuildResult> {
    return this.builder.build(sketch, board, options);
  }

  /** Stops a build or a download. */
  stop(): void {
    this.work.stop();
  }

  /** When Anu closes: ends every arduino-cli we started, except an upload. */
  close(): void {
    this.cli.stopAll();
  }

  /** The folder of the last good build, for an upload. */
  programFolder(program: string, board: BoardId): string | undefined {
    return this.builder.programFolder(program, board);
  }

  packs(): Promise<readonly Pack[]> {
    return this.lists.packs();
  }
  installPack(id: string): Promise<Outcome> {
    return this.lists.installPack(id);
  }
  removePack(id: string): Promise<Outcome> {
    return this.lists.removePack(id);
  }
  libraries(search: string): Promise<readonly Library[]> {
    return this.lists.libraries(search);
  }
  installLibrary(name: string): Promise<Outcome> {
    return this.lists.installLibrary(name);
  }
  removeLibrary(name: string): Promise<Outcome> {
    return this.lists.removeLibrary(name);
  }
  usbBoards(): Promise<readonly UsbBoard[]> {
    return this.lists.usbBoards();
  }
}
