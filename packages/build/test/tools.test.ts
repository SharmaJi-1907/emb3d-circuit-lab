import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateRawSync, gzipSync } from 'node:zlib';
import type { CodeEvent, Outcome } from '@anu/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checksumIn, CLI_VERSION, fetchTools, fileInTar, fileInZip, foldersOf, toolsDownload, type Fetch, type Release } from '../src/index.ts';
import { bench, FAKE, type Bench } from './helpers.ts';

/** A tar archive as `tar` writes it: a 512-byte header for each file, then its bytes, padded. */
function tar(entries: readonly { name: string; data?: Buffer; kind?: string }[]): Buffer {
  const blocks: Buffer[] = [];
  for (const { name, data = Buffer.alloc(0), kind = '0' } of entries) {
    const header = Buffer.alloc(512);
    header.write(name, 0, 100, 'latin1');
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'latin1');
    header.write(kind, 156, 1, 'latin1');
    header.write('ustar\0', 257, 6, 'latin1');
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

/** A zip archive as Windows tools write it: each file with a small header, then the list of all files. */
function zip(entries: readonly { name: string; data: Buffer; stored?: boolean }[]): Buffer {
  const files: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const { name, data, stored } of entries) {
    const packed = stored ? data : deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    files.push(local, Buffer.from(name), packed);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...files, ...list, end]);
}

const CHECKSUMS = `https://github.com/arduino/arduino-cli/releases/download/v${CLI_VERSION}/${CLI_VERSION}-checksums.txt`;
const FILE = 'arduino-cli_test.tar.gz';
const ARCHIVE = `https://downloads.arduino.cc/arduino-cli/${FILE}`;
const sha = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

interface Site {
  readonly fetch: Fetch;
  readonly asked: string[];
}
/** A pretend internet: what each address answers. A string that starts with `>` sends on to another address. */
function site(pages: Record<string, string | Buffer | number | (() => Response)>): Site {
  const asked: string[] = [];
  return {
    asked,
    fetch: async (url, init) => {
      asked.push(url);
      expect(init.redirect).toBe('manual');
      const page = pages[url];
      if (typeof page === 'function') return page();
      if (typeof page === 'string' && page.startsWith('>')) return new Response(null, { status: 302, headers: { location: page.slice(1) } });
      if (page === undefined || typeof page === 'number') return new Response('no', { status: page ?? 404 });
      return new Response(typeof page === 'string' ? page : new Uint8Array(page), { status: 200, headers: { 'content-length': String(Buffer.byteLength(page)) } });
    },
  };
}

describe('fetching arduino-cli', () => {
  let b: Bench;
  let program: Buffer;
  let archive: Buffer;
  let release: Release;
  beforeEach(async () => {
    b = await bench({ cli: 'own' });
    // The "program" inside the archive is the tests' stand-in, so it can be started and asked for its version.
    program = await readFile(FAKE);
    archive = gzipSync(tar([{ name: 'LICENSE.txt', data: Buffer.from('GPL') }, { name: 'arduino-cli', data: program }]));
    release = { file: FILE, sha256: sha(archive), bytes: archive.length };
  });
  afterEach(() => b.close());

  let events: CodeEvent[];
  beforeEach(() => void (events = []));
  const get = (fetch: Fetch, more: Partial<Parameters<typeof fetchTools>[0]> = {}): Promise<Outcome> =>
    fetchTools({
      folders: foldersOf(b.home),
      signal: new AbortController().signal,
      tell: (event) => events.push(event),
      versionOf: async () => CLI_VERSION,
      fetch,
      release,
      ...more,
    });
  const good = (): Record<string, string | Buffer> => ({
    [CHECKSUMS]: '>https://release-assets.githubusercontent.com/list?sig=1',
    'https://release-assets.githubusercontent.com/list?sig=1': `${'0'.repeat(64)}  other.zip\n${release.sha256}  ${FILE}\n`,
    [ARCHIVE]: archive,
  });
  const nothingInstalled = async (): Promise<void> => expect(await readdir(join(b.home, 'bin')).catch(() => [])).toEqual([]);

  it('installs the program when the checksum is the published one and the one Anu knows', async () => {
    const { fetch, asked } = site(good());
    expect(await get(fetch)).toEqual({ ok: true });
    expect(asked).toEqual([CHECKSUMS, 'https://release-assets.githubusercontent.com/list?sig=1', ARCHIVE]);
    const installed = join(b.home, 'bin', 'arduino-cli');
    expect(await readFile(installed)).toEqual(program);
    expect((await stat(installed)).mode & 0o777).toBe(0o755);
    expect(await readdir(join(b.home, 'bin'))).toEqual(['arduino-cli']);
    expect(events.at(-1)).toEqual({ type: 'progress', text: 'Unpacking arduino-cli…', share: null });
    expect(events).toContainEqual({ type: 'progress', text: `Downloading arduino-cli ${CLI_VERSION}…`, share: 1 });
  });

  it('refuses a file that is not the published one', async () => {
    const changed = Buffer.from(archive);
    changed[changed.length - 20]! ^= 1;
    const outcome = await get(site({ ...good(), [ARCHIVE]: changed }).fetch);
    expect(outcome).toMatchObject({ ok: false, text: expect.stringContaining('its checksum is wrong') });
    await nothingInstalled();
  });

  it('refuses when Arduino publishes another checksum than the one Anu was made with, and does not even download', async () => {
    const pages = { ...good(), 'https://release-assets.githubusercontent.com/list?sig=1': `${'a'.repeat(64)}  ${FILE}\n` };
    const { fetch, asked } = site(pages);
    expect(await get(fetch)).toMatchObject({ ok: false, text: expect.stringContaining('not the one this version of Anu knows') });
    expect(asked).not.toContain(ARCHIVE);
    // A list that does not name the file at all is no better.
    expect(await get(site({ ...pages, 'https://release-assets.githubusercontent.com/list?sig=1': 'nothing here' }).fetch)).toMatchObject({ ok: false });
    await nothingInstalled();
  });

  it.each([
    ['without encryption', 'http://downloads.arduino.cc/arduino-cli/x'],
    ['another server', 'https://evil.example/arduino-cli.tar.gz'],
    ['a look-alike server', 'https://downloads.arduino.cc.evil.example/x'],
    ['a name and password', 'https://user:pass@downloads.arduino.cc/x'],
    ['a file on this computer', 'file:///etc/passwd'],
  ])('does not follow when it is sent on to %s', async (_what, where) => {
    const { fetch, asked } = site({ ...good(), [ARCHIVE]: `>${where}` });
    expect(await get(fetch)).toMatchObject({ ok: false, text: expect.stringContaining('does not trust') });
    expect(asked).not.toContain(where);
    await nothingInstalled();
  });

  it('gives up when it is sent round in circles', async () => {
    const { fetch, asked } = site({ ...good(), [ARCHIVE]: `>${ARCHIVE}` });
    expect(await get(fetch)).toMatchObject({ ok: false, text: expect.stringContaining('too many times') });
    expect(asked.length).toBeLessThan(12);
  });

  it('does not take a file that is far too big, whatever the server says about its size', async () => {
    const huge = (): Response => new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)) }), { status: 200 });
    expect(await get(site({ ...good(), [ARCHIVE]: huge }).fetch)).toMatchObject({ ok: false, text: expect.stringContaining('much bigger') });
    const claims = (): Response => new Response('x', { status: 200, headers: { 'content-length': String(10 ** 10) } });
    expect(await get(site({ ...good(), [ARCHIVE]: claims }).fetch)).toMatchObject({ ok: false, text: expect.stringContaining('much bigger') });
    expect(await get(site({ ...good(), [CHECKSUMS]: 'x'.repeat(100_000) }).fetch)).toMatchObject({ ok: false });
    await nothingInstalled();
  }, 20_000);

  it('says plainly when the server or the network fails', async () => {
    expect(await get(site({ ...good(), [ARCHIVE]: 503 }).fetch)).toEqual({ ok: false, text: 'The server did not give the file (answer 503).' });
    const offline: Fetch = async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) });
    };
    expect(await get(offline)).toEqual({ ok: false, text: 'arduino-cli could not be downloaded. Check the internet connection and try again (ENOTFOUND).' });
  });

  it.each([
    ['is not an archive', () => Buffer.from('plain text')],
    ['holds no arduino-cli', () => gzipSync(tar([{ name: 'other', data: Buffer.from('x') }]))],
    ['holds arduino-cli only in a folder', () => gzipSync(tar([{ name: '../arduino-cli', data: Buffer.from('x') }, { name: 'bin/arduino-cli', data: Buffer.from('x') }]))],
    ['holds a link called arduino-cli', () => gzipSync(tar([{ name: 'arduino-cli', kind: '2' }]))],
    ['is cut off', () => gzipSync(tar([{ name: 'arduino-cli', data: Buffer.alloc(4096, 1) }]).subarray(0, 1024))],
  ])('refuses a download that %s', async (_what, make) => {
    const bad = make();
    release = { file: FILE, sha256: sha(bad), bytes: null };
    expect(await get(site({ ...good(), [ARCHIVE]: bad }).fetch)).toMatchObject({ ok: false, text: expect.stringContaining('could not be unpacked') });
    await nothingInstalled();
  });

  it('takes the program for Windows out of a zip archive, under a name Windows can start', async () => {
    const name = 'arduino-cli_test.zip';
    const address = `https://downloads.arduino.cc/arduino-cli/${name}`;
    const packed = zip([{ name: 'LICENSE.txt', data: Buffer.from('GPL') }, { name: 'arduino-cli.exe', data: program }]);
    const known = { file: name, sha256: sha(packed), bytes: packed.length };
    let asked = '';
    const pages = { ...good(), 'https://release-assets.githubusercontent.com/list?sig=1': `${known.sha256}  ${name}\n`, [address]: packed };
    const versionOf = async (path: string): Promise<string> => ((asked = path), CLI_VERSION);
    expect(await get(site(pages).fetch, { folders: foldersOf(b.home, 'win32'), release: known, versionOf })).toEqual({ ok: true });
    expect(asked).toMatch(/\.tmp\.exe$/);
    expect(await readdir(join(b.home, 'bin'))).toEqual(['arduino-cli.exe']);
    expect(await readFile(join(b.home, 'bin', 'arduino-cli.exe'))).toEqual(program);
  });

  it('refuses a program that does not run here, and leaves nothing behind', async () => {
    expect(await get(site(good()).fetch, { versionOf: async () => undefined })).toMatchObject({ ok: false, text: expect.stringContaining('does not run on this computer') });
    expect(await get(site(good()).fetch, { versionOf: async () => '9.9.9' })).toMatchObject({ ok: false });
    await nothingInstalled();
  });

  it('has no file for a computer it does not know', async () => {
    const { fetch, asked } = site(good());
    const { release: _none, ...rest } = { release };
    expect(await fetchTools({ folders: foldersOf(b.home), signal: new AbortController().signal, tell: () => {}, versionOf: async () => CLI_VERSION, fetch, platform: 'sunos', arch: 'sparc', ...rest })).toMatchObject({ ok: false, text: expect.stringContaining('Install arduino-cli yourself') });
    expect(asked).toEqual([]);
    expect(toolsDownload('sunos', 'sparc')).toBeNull();
    expect(toolsDownload('linux', 'x64')).toBe(17_630_765);
    expect(toolsDownload('win32', 'x64')).toBe(17_965_819);
  });

  it('takes nothing but the real file when it is asked through getTools', async () => {
    const one = await bench({ cli: 'own', fetch: site(good()).fetch });
    try {
      expect(await one.tools.tools()).toBeNull();
      // The release that Anu really knows is not the test archive, so this must be refused: nothing but the real file gets in.
      expect(await one.tools.getTools()).toMatchObject({ ok: false });
      expect(await one.tools.tools()).toBeNull();
    } finally {
      await one.close();
    }
  });

  it('stop ends a download', async () => {
    let started = false;
    const slow: Fetch = async (url, init) => {
      if (url !== ARCHIVE) return site(good()).fetch(url, init);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          started = true;
          controller.enqueue(new Uint8Array(10));
          init.signal.addEventListener('abort', () => controller.error(init.signal.reason));
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-length': '1000' } });
    };
    const stopper = new AbortController();
    const getting = get(slow, { signal: stopper.signal });
    await expect.poll(() => started).toBe(true);
    stopper.abort();
    expect(await getting).toEqual({ ok: false, text: 'The download was stopped.' });
    await nothingInstalled();
  });
});

it('finds a file’s checksum in the published list', () => {
  const list = `${'a'.repeat(64)}  arduino-cli_1.5.1_Linux_64bit.tar.gz\n${'B'.repeat(64)} *other.zip\nrubbish line\n${'c'.repeat(63)}  short.tar.gz\n`;
  expect(checksumIn(list, 'arduino-cli_1.5.1_Linux_64bit.tar.gz')).toBe('a'.repeat(64));
  expect(checksumIn(list, 'other.zip')).toBe('b'.repeat(64));
  expect(checksumIn(list, 'short.tar.gz')).toBeUndefined();
  expect(checksumIn(list, 'missing')).toBeUndefined();
});

it('takes one ordinary file out of an archive and nothing else', () => {
  const data = Buffer.from('#!/bin/sh\necho hi\n');
  const archive = tar([{ name: 'LICENSE.txt', data: Buffer.alloc(700, 65) }, { name: 'arduino-cli', data }]);
  expect(fileInTar(archive, 'arduino-cli')).toEqual(data);
  expect(fileInTar(archive, 'LICENSE.txt')?.length).toBe(700);
  expect(fileInTar(archive, 'nothing')).toBeUndefined();
  expect(fileInTar(Buffer.alloc(100), 'arduino-cli')).toBeUndefined();
  // A size that points past the end of the archive.
  const lying = tar([{ name: 'arduino-cli', data }]);
  lying.write('77777777777\0', 124, 12, 'latin1');
  expect(fileInTar(lying, 'arduino-cli')).toBeUndefined();
});

it('finds a file in a zip archive, packed or not, and nothing else', () => {
  const data = Buffer.from('program '.repeat(200));
  const archive = zip([{ name: 'LICENSE.txt', data: Buffer.alloc(700, 65), stored: true }, { name: 'bin/arduino-cli.exe', data: Buffer.from('x') }, { name: 'arduino-cli.exe', data }]);
  expect(fileInZip(archive, 'arduino-cli.exe')).toEqual(data);
  expect(fileInZip(archive, 'LICENSE.txt')?.length).toBe(700);
  expect(fileInZip(archive, 'nothing')).toBeUndefined();
  expect(fileInZip(Buffer.alloc(100), 'arduino-cli.exe')).toBeUndefined();
  // Cut off, or with a list that points outside the file: refused or thrown, never read past the end.
  for (let length = 0; length < archive.length; length += 7) expect(fileInZip(archive.subarray(0, length), 'arduino-cli.exe')).toBeUndefined();
  const wrong = Buffer.from(archive);
  wrong.writeUInt32LE(0xfffffff0, wrong.length - 6);
  expect(fileInZip(wrong, 'arduino-cli.exe')).toBeUndefined();
});
