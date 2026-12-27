// Fetches arduino-cli from its maker, and takes it only when it is exactly the file they published.
import { createHash, randomBytes } from 'node:crypto';
import { chmod, mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { gunzipSync, inflateRawSync } from 'node:zlib';
import type { CodeEvent, Outcome } from '@anu/contract';
import type { Folders } from './cli.ts';

/** The version Anu was tested with. `getTools` fetches this one and no other. */
export const CLI_VERSION = '1.5.1';

/**
 * The files of that version, with their SHA-256 as Arduino published them in
 * https://github.com/arduino/arduino-cli/releases/download/v1.5.1/1.5.1-checksums.txt (read on 2026-12-27).
 * The Linux x64 file was fetched from downloads.arduino.cc that day and had this checksum. The size of the Windows file
 * is what that server gave for it.
 */
export interface Release {
  readonly file: string;
  readonly sha256: string;
  /** Null: not measured. */
  readonly bytes: number | null;
}
const FILES: Readonly<Record<string, Release>> = {
  'linux-x64': { file: 'arduino-cli_1.5.1_Linux_64bit.tar.gz', sha256: '28a8e119c498a25607821c36cb2dc49e8463941b261a0d99091baa7bc692dd2b', bytes: 17_630_765 },
  'linux-arm64': { file: 'arduino-cli_1.5.1_Linux_ARM64.tar.gz', sha256: '1e69e077479f300614d4551334e0a33f08ee40b04315d83b8e7e0e94f0d0ee62', bytes: null },
  'win32-x64': { file: 'arduino-cli_1.5.1_Windows_64bit.zip', sha256: 'fabe42e0eb04d00e776a66178299ff95a46c623dbc260f997e58fd514853dd40', bytes: 17_965_819 },
};

const PROGRAM_URL = 'https://downloads.arduino.cc/arduino-cli/';
const CHECKSUMS_URL = `https://github.com/arduino/arduino-cli/releases/download/v${CLI_VERSION}/${CLI_VERSION}-checksums.txt`;
/** The only servers arduino-cli may come from, also after being sent on. */
const CLI_HOSTS: ReadonlySet<string> = new Set(['downloads.arduino.cc', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);
const MAX_HOPS = 5;
const MAX_CHECKSUMS = 64 * 1024;
const MAX_ARCHIVE = 64 * 1024 * 1024;
const MAX_PROGRAM = 128 * 1024 * 1024;

/** What `getTools` would download for this computer, in bytes, or null when Anu has no file for it or does not know. */
export const toolsDownload = (platform: string = process.platform, arch: string = process.arch): number | null => FILES[`${platform}-${arch}`]?.bytes ?? null;

export type Fetch = (url: string, init: { redirect: 'manual'; signal: AbortSignal }) => Promise<Response>;

/** A reason the user can read. Anything else that goes wrong is a fault of ours. */
class Refusal extends Error {}

/** Reads an address into memory, over https only, from these servers only, and never more than `most` bytes. */
async function download(fetch: Fetch, address: string, most: number, signal: AbortSignal, hosts: ReadonlySet<string>, progress?: (share: number | null) => void): Promise<Buffer> {
  let url = new URL(address);
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.username || url.password) throw new Refusal('The download was sent to a place Anu does not trust, so it was stopped.');
    if (hop > MAX_HOPS) throw new Refusal('The download was sent on too many times, so it was stopped.');
    const response = await fetch(url.href, { redirect: 'manual', signal });
    const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (next !== null) {
      await response.body?.cancel();
      url = new URL(next, url);
      continue;
    }
    if (response.status !== 200 || !response.body) throw new Refusal(`The server did not give the file (answer ${response.status}).`);
    const expected = Number(response.headers.get('content-length'));
    const total = Number.isSafeInteger(expected) && expected > 0 ? expected : null;
    if (total !== null && total > most) throw new Refusal('The file is much bigger than it should be, so it was not downloaded.');
    const pieces: Uint8Array[] = [];
    let size = 0;
    for await (const piece of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += piece.length;
      if (size > most) {
        await response.body.cancel().catch(() => {});
        throw new Refusal('The file is much bigger than it should be, so it was not downloaded.');
      }
      pieces.push(piece);
      progress?.(total === null ? null : Math.min(1, size / total));
    }
    return Buffer.concat(pieces);
  }
}

/** The checksum that the published list gives for a file. */
export function checksumIn(list: string, file: string): string | undefined {
  for (const line of list.split('\n')) {
    const found = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/i.exec(line);
    if (found && found[2] === file) return found[1]!.toLowerCase();
  }
  return undefined;
}

/** Takes one ordinary file out of a tar archive. Nothing else in the archive is touched, and no name from it becomes a path. */
export function fileInTar(tar: Buffer, name: string): Buffer | undefined {
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) return undefined;
    const field = (from: number, length: number): string => header.subarray(from, from + length).toString('latin1').replace(/\0.*$/, '');
    const size = Number.parseInt(field(124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0) return undefined;
    const kind = field(156, 1);
    const data = at + 512;
    if ((kind === '0' || kind === '') && `${field(345, 155) ? `${field(345, 155)}/` : ''}${field(0, 100)}` === name) {
      return data + size <= tar.length && size <= MAX_PROGRAM ? tar.subarray(data, data + size) : undefined;
    }
    at = data + Math.ceil(size / 512) * 512;
  }
  return undefined;
}

/** The same for a zip archive, which is what Arduino publishes for Windows. */
export function fileInZip(zip: Buffer, name: string): Buffer | undefined {
  // The list of files stands at the end, before a remark of at most 64 kB.
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0 || end + 22 > zip.length) return undefined;
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) return undefined;
    const [nameLength, extra, remark] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    if (zip.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      const [method, packed, size, local] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24), zip.readUInt32LE(at + 42)];
      if (size > MAX_PROGRAM || local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) return undefined;
      const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(from, from + packed);
      if (data.length !== packed || (method !== 0 && method !== 8)) return undefined;
      const file = method === 0 ? data : inflateRawSync(data, { maxOutputLength: size + 1 });
      return file.length === size ? file : undefined;
    }
    at += 46 + nameLength + extra + remark;
  }
  return undefined;
}

/** Not for every piece: a message for every few kilobytes would flood the window. */
function telling(text: string, tell: (event: CodeEvent) => void): (share: number | null) => void {
  let last = 0;
  return (share) => {
    if (share !== null && share - last < 0.02 && share < 1) return;
    last = share ?? 0;
    tell({ type: 'progress', text, share });
  };
}

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code ?? ((error as Error).cause as NodeJS.ErrnoException | undefined)?.code;

export interface FetchOptions {
  readonly folders: Folders;
  readonly signal: AbortSignal;
  readonly tell: (event: CodeEvent) => void;
  /** Asks the new program for its version, to see that it runs on this computer. */
  readonly versionOf: (program: string) => Promise<string | undefined>;
  readonly fetch?: Fetch;
  readonly platform?: string;
  readonly arch?: string;
  /** Only the tests give another file than the one this version of Anu was made with. */
  readonly release?: Release;
}

/** Downloads, checks and installs our own copy of arduino-cli. Only ever called because the user asked. */
export async function fetchTools(options: FetchOptions): Promise<Outcome> {
  const { folders, signal, tell } = options;
  const wanted = options.release ?? FILES[`${options.platform ?? process.platform}-${options.arch ?? process.arch}`];
  if (!wanted) return { ok: false, text: 'Anu cannot fetch arduino-cli for this kind of computer yet. Install arduino-cli yourself, and Anu will find it.' };
  const fetch: Fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
  // With the ending of the program itself: Windows starts nothing that does not end in .exe.
  const temporary = join(dirname(folders.program), `.arduino-cli.${randomBytes(4).toString('hex')}.tmp${extname(folders.program)}`);
  try {
    tell({ type: 'progress', text: 'Asking Arduino for the checksum of arduino-cli…', share: null });
    const published = checksumIn((await download(fetch, CHECKSUMS_URL, MAX_CHECKSUMS, signal, CLI_HOSTS)).toString('utf8'), wanted.file);
    // Two things must agree with the file: what Arduino publishes today, and what this version of Anu was made with.
    if (published !== wanted.sha256) throw new Refusal('The checksum Arduino publishes for arduino-cli is not the one this version of Anu knows. Nothing was installed.');
    const text = `Downloading arduino-cli ${CLI_VERSION}…`;
    tell({ type: 'progress', text, share: 0 });
    const archive = await download(fetch, `${PROGRAM_URL}${wanted.file}`, MAX_ARCHIVE, signal, CLI_HOSTS, telling(text, tell));
    if (createHash('sha256').update(archive).digest('hex') !== wanted.sha256) throw new Refusal('The downloaded file is not the one Arduino published: its checksum is wrong. Nothing was installed. Try again; if it happens again, do not trust this network.');
    tell({ type: 'progress', text: 'Unpacking arduino-cli…', share: null });
    let program: Buffer | undefined;
    try {
      program = wanted.file.endsWith('.zip') ? fileInZip(archive, 'arduino-cli.exe') : fileInTar(gunzipSync(archive, { maxOutputLength: MAX_PROGRAM + 1024 * 1024 }), 'arduino-cli');
    } catch {
      program = undefined;
    }
    if (!program) throw new Refusal('The downloaded file could not be unpacked. Nothing was installed.');
    await mkdir(dirname(folders.program), { recursive: true, mode: 0o700 });
    const file = await open(temporary, 'wx', 0o700);
    try {
      await file.writeFile(program);
      await file.sync();
    } finally {
      await file.close();
    }
    await chmod(temporary, 0o755);
    const version = await options.versionOf(temporary);
    if (version !== CLI_VERSION) throw new Refusal('The downloaded arduino-cli does not run on this computer. Nothing was installed.');
    await rename(temporary, folders.program);
    return { ok: true };
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    if (signal.aborted) return { ok: false, text: 'The download was stopped.' };
    if (error instanceof Refusal) return { ok: false, text: error.message };
    const code = codeOf(error);
    if (code === 'ENOSPC' || code === 'EDQUOT') return { ok: false, text: 'The disk is full.' };
    return { ok: false, text: `arduino-cli could not be downloaded. Check the internet connection and try again${code ? ` (${code})` : ''}.` };
  }
}

/** A file that this version of Anu knows by its checksum. */
export interface KnownFile {
  readonly url: string;
  readonly sha256: string;
  readonly bytes: number;
  /** What it is, for the user: "MicroPython 1.29.0". */
  readonly name: string;
}

/** Fetches such a file into memory, from the server in its address and no other. Only ever called because the user agreed to it. */
export async function fetchKnown(file: KnownFile, signal: AbortSignal, tell: (event: CodeEvent) => void, fetch: Fetch = (url, init) => globalThis.fetch(url, init)): Promise<Uint8Array | string> {
  const text = `Downloading ${file.name}…`;
  tell({ type: 'progress', text, share: 0 });
  try {
    const bytes = await download(fetch, file.url, file.bytes, signal, new Set([new URL(file.url).hostname]), telling(text, tell));
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) return 'The downloaded file is not the one this version of Anu knows: its checksum is wrong. Nothing was done with it.';
    return new Uint8Array(bytes);
  } catch (error) {
    if (signal.aborted) return 'The download was stopped.';
    if (error instanceof Refusal) return error.message;
    const code = codeOf(error);
    return `${file.name} could not be downloaded. Check the internet connection and try again${code ? ` (${code})` : ''}.`;
  }
}
