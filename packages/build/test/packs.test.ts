import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envFor, foldersOf, isBoard, isLibraryName, isPackId, KNOWN, isSearch, progressOf, usbBoardsIn } from '../src/index.ts';
import { alive, bench, BLINK, type Bench } from './helpers.ts';

let b: Bench;
beforeEach(async () => void (b = await bench()));
afterEach(() => b.close());

/** As `arduino-cli core search --json` answers, cut down. */
const SEARCH = {
  platforms: [
    {
      id: 'arduino:avr',
      installed_version: '1.8.8',
      latest_version: '1.8.8',
      releases: { '1.8.7': { name: 'Arduino AVR Boards', boards: [{ name: 'Arduino UNO' }] }, '1.8.8': { name: 'Arduino AVR Boards', installed: true, boards: [{ name: 'Arduino UNO', fqbn: 'arduino:avr:uno' }, { name: 'Arduino Nano', fqbn: 'arduino:avr:nano' }] } },
    },
    { id: 'arduino:samd', installed_version: '', latest_version: '1.8.14', releases: { '1.8.14': { name: 'Arduino SAMD Boards', boards: [{ name: 'Arduino Zero' }] } } },
    { id: 'bad id', latest_version: '1' },
    'rubbish',
  ],
};
const INDEX = {
  packages: [
    {
      name: 'arduino',
      platforms: [{ architecture: 'samd', version: '1.8.14', size: '1000', toolsDependencies: [{ packager: 'arduino', name: 'gcc', version: '7' }, { packager: 'arduino', name: 'here', version: '1' }] }],
      tools: [
        { name: 'gcc', version: '7', systems: [{ host: 'i686-mingw32', size: '9' }, { host: 'x86_64-pc-linux-gnu', size: '200' }, { host: 'aarch64-linux-gnu', size: '300' }] },
        { name: 'here', version: '1', systems: [{ host: 'x86_64-linux-gnu', size: '5000' }] },
      ],
    },
  ],
};

describe('packs', () => {
  it('offers the packs it knows with their sizes before any list was downloaded', async () => {
    await b.plan({ 'core search': { out: { platforms: [] } } });
    const packs = await b.tools.packs();
    expect(packs.map((pack) => pack.id)).toEqual(['arduino:avr', 'arduino:mbed_rp2040', 'esp32:esp32', 'esp8266:esp8266', 'STMicroelectronics:stm32']);
    expect(packs[0]).toMatchObject({ id: 'arduino:avr', name: 'Arduino AVR Boards', installed: null, newest: '1.8.8' });
    expect(packs[0]!.boards.map((board) => board.id)).toEqual(expect.arrayContaining(['arduino:avr:uno', 'arduino:avr:nano', 'arduino:avr:nano:cpu=atmega328old', 'arduino:avr:mega', 'arduino:avr:leonardo', 'arduino:avr:micro', 'arduino:avr:pro']));
    if (process.platform === 'linux' && process.arch === 'x64') expect(packs.map((pack) => pack.download)).toEqual([48_985_948, 113_281_328, 1_812_989_748, 114_400_610, 369_801_890]);
    // Whoever downloads from somebody other than Arduino is told so.
    expect(packs.map((pack) => pack.maker)).toEqual([undefined, undefined, 'Espressif', 'the ESP8266 community', 'STMicroelectronics']);
    // Listing must never go to the internet.
    expect((await b.calls()).find((call) => call.args.includes('search'))?.env.ARDUINO_NETWORK_PROXY).toBe('http://127.0.0.1:9');
  });

  it('lists what the downloaded list holds, with the bytes still to fetch', async () => {
    await b.plan({ 'core search': { out: SEARCH } });
    await writeFile(join(b.home, 'data', 'package_index.json'), JSON.stringify(INDEX));
    await mkdir(join(b.home, 'data', 'packages', 'arduino', 'tools', 'here', '1'), { recursive: true });
    const packs = await b.tools.packs();
    // The packs Anu knows come first, in Anu's own order.
    expect(packs.map((p) => p.id)).toEqual([...KNOWN.map((pack) => pack.id), 'arduino:samd']);
    expect(packs[0]).toMatchObject({ installed: '1.8.8', newest: '1.8.8' });
    expect(packs.at(-1)).toMatchObject({ installed: null, newest: '1.8.14', boards: [] });
    // The tool that is already here is not counted again. A pack the list does not describe has no size.
    const samd = packs.at(-1)!.download;
    if (process.platform === 'linux') expect(samd).toBe(process.arch === 'x64' ? 1200 : process.arch === 'arm64' ? 1300 : null);
    expect(packs[0]!.download).toBeNull();
  });

  it('installs with the internet, tells the progress, and never runs a pack’s own scripts', async () => {
    await b.plan({
      'core search': { out: { platforms: [] } },
      'core update-index': { out: '\rDownloading index: package_index.tar.bz2 0 B / 112.81 KiB    0.00%\rDownloading index: package_index.tar.bz2 downloaded\n' },
      'core install': { out: 'Downloading packages...\n\rarduino:avr-gcc@7.3.0 12.30 MiB / 35.89 MiB   34.27%\rarduino:avr-gcc@7.3.0 35.89 MiB / 35.89 MiB  100.00%\rarduino:avr-gcc@7.3.0 downloaded\nPlatform arduino:avr@1.8.8 installed\n' },
    });
    expect(await b.tools.installPack('arduino:avr')).toEqual({ ok: true });
    const calls = (await b.calls()).filter((call) => !call.args.includes('search') && !call.args.includes('version'));
    expect(calls.map((call) => call.args.slice(2))).toEqual([['core', 'update-index', '--no-color'], ['core', 'install', '--no-color', '--skip-post-install', '--', 'arduino:avr']]);
    for (const call of calls) expect(Object.keys(call.env)).not.toContain('ARDUINO_NETWORK_PROXY');
    expect(b.events).toContainEqual({ type: 'progress', text: 'arduino:avr-gcc@7.3.0', share: 0.3427 });
    expect(b.events).toContainEqual({ type: 'progress', text: 'Platform arduino:avr@1.8.8 installed', share: null });
  });

  it('fetches the list of another maker only for a pack of that maker, and names it from then on', async () => {
    const list = KNOWN.find((pack) => pack.id === 'esp8266:esp8266')!.list!;
    await b.plan({
      'core search': { out: { platforms: [] } },
      'core update-index': { write: { 'package_esp8266com_index.json': '{"packages":[]}' } },
      'core install': { out: 'Platform esp8266:esp8266@3.1.2 installed\n' },
    });
    expect(await b.tools.installPack('esp8266:esp8266')).toEqual({ ok: true });
    const made = (await b.calls()).filter((call) => !call.args.includes('version'));
    const search = made[0];
    const [update, install] = made.filter((call) => !call.args.includes('search'));
    expect(update!.args.slice(2)).toEqual(['core', 'update-index', '--no-color', '--additional-urls', list]);
    expect(search!.env.ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS).toBeUndefined();
    expect(install!.env.ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS).toBe(list);
    // Both lists at once, as arduino-cli takes them. What the user has set for their own arduino-cli does not count.
    await writeFile(join(b.home, 'data', 'package_stmicroelectronics_index.json'), '{}');
    const both = envFor(foldersOf(b.home), false, { ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS: 'https://evil.example/x.json' }).ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS;
    expect(both).toBe(KNOWN.flatMap((pack) => pack.list ?? []).join(' '));
  });

  describe.skipIf(process.platform !== 'linux' || process.arch !== 'x64')('a pack whose real size is only known from the list of its maker', () => {
    const id = 'esp8266:esp8266';
    const seen = KNOWN.find((pack) => pack.id === id)!.sizes['linux-x64']!;
    const installs = async (): Promise<number> => (await b.calls()).filter((call) => call.args.includes('install')).length;
    const plan = async (size: number): Promise<void> => {
      const list = JSON.stringify({ packages: [{ name: 'esp8266', platforms: [{ architecture: 'esp8266', version: '3.1.2', size: String(size), toolsDependencies: [] }] }] });
      // arduino-cli tells of the pack once the maker's list is there.
      const after = { 'core search': { out: { platforms: [{ id, latest_version: '3.1.2', releases: { '3.1.2': { name: 'esp8266' } } }] } }, 'core install': { out: 'installed\n' } };
      await b.plan({ 'core search': { out: { platforms: [] } }, 'core update-index': { write: { 'package_esp8266com_index.json': list, 'plan.json': JSON.stringify(after) } } });
      // Arduino's own list is there already: else the maker's would be fetched every time.
      await writeFile(join(b.home, 'data', 'package_index.json'), '{"packages":[]}');
    };

    it('is asked about again when it is much bigger than the user has seen', async () => {
      await plan(Math.ceil(seen * 1.2));
      expect(await b.tools.installPack(id)).toEqual({ ok: false, text: 'Nothing was installed yet: this pack is bigger now, 131 MB to download and not 109 MB. If that is all right, press Install again.' });
      expect(await installs()).toBe(0);
      // Now the list of packs shows the real size, and the next press is a yes to it.
      expect((await b.tools.packs()).find((pack) => pack.id === id)!.download).toBe(Math.ceil(seen * 1.2));
      expect(await b.tools.installPack(id)).toEqual({ ok: true });
      expect(await installs()).toBe(1);
    });

    it('is installed at once when it is only a little bigger', async () => {
      await plan(Math.floor(seen * 1.09));
      expect(await b.tools.installPack(id)).toEqual({ ok: true });
      expect(await installs()).toBe(1);
    });
  });

  it('knows every board by a name arduino-cli takes, and every list by https at its maker', () => {
    const ids = KNOWN.flatMap((pack) => pack.boards.map((board) => ({ board: board.id, pack: pack.id })));
    for (const { board, pack } of ids) expect(isBoard(board) && board.startsWith(`${pack}:`), board).toBe(true);
    expect(new Set(ids.map(({ board }) => board)).size).toBe(ids.length);
    expect(KNOWN.flatMap((pack) => (pack.list === undefined ? [] : [new URL(pack.list)])).map((url) => `${url.protocol}//${url.host}`)).toEqual(['https://arduino.esp8266.com', 'https://github.com']);
  });

  it.each(['arduino:nosuch', '--additional-urls=https://evil.example/x.json', 'arduino:avr; id', 'arduino:avr@1.0.0', 'arduino', '', 5, null])('refuses to install %j', async (id) => {
    await b.plan({ 'core search': { out: SEARCH } });
    expect(await b.tools.installPack(id as string)).toEqual({ ok: false, text: 'Anu does not know a pack with that name.' });
    expect(await b.tools.removePack(id as string)).toEqual({ ok: false, text: 'That pack is not installed.' });
    expect((await b.calls()).filter((call) => call.args.includes('install') || call.args.includes('uninstall'))).toEqual([]);
  });

  it('removes only a pack that is installed, without the internet', async () => {
    await b.plan({ 'core search': { out: SEARCH }, 'core uninstall': { out: 'Uninstalling arduino:avr@1.8.8...\nPlatform arduino:avr@1.8.8 uninstalled\n' } });
    expect(await b.tools.removePack('arduino:samd')).toMatchObject({ ok: false });
    expect(await b.tools.removePack('arduino:avr')).toEqual({ ok: true });
    const call = (await b.calls()).find((c) => c.args.includes('uninstall'))!;
    expect(call.args.slice(2)).toEqual(['core', 'uninstall', '--no-color', '--skip-pre-uninstall', '--', 'arduino:avr']);
    expect(call.env.ARDUINO_NETWORK_PROXY).toBe('http://127.0.0.1:9');
  });

  it('says why an install failed, in plain words and without paths', async () => {
    await b.plan({ 'core search': { out: SEARCH }, 'core install': { err: 'Error during install: Get "https://downloads.arduino.cc/x": dial tcp: lookup downloads.arduino.cc: no such host\n', code: 1 } });
    expect(await b.tools.installPack('arduino:samd')).toEqual({ ok: false, text: 'The download failed. Check the internet connection and try again.' });
    await b.plan({ 'core search': { out: SEARCH }, 'core install': { err: `Error during install: cannot write $DATA/packages/x: permission denied\n`, code: 1 } });
    expect(await b.tools.installPack('arduino:samd')).toEqual({ ok: false, text: 'Error during install: cannot write packs/packages/x: permission denied' });
    // arduino-cli 1.5.1 ends "well" after some errors, so its words count too.
    await b.plan({ 'core search': { out: SEARCH }, 'core install': { out: "Invalid argument passed: Platform 'arduino:samd' not found\n", code: 0 } });
    expect(await b.tools.installPack('arduino:samd')).toMatchObject({ ok: false, text: expect.stringContaining('not found') });
  });
});

describe('one thing at a time', () => {
  it('a download can be stopped, and nothing else starts while it runs', async () => {
    await b.plan({ 'core search': { out: SEARCH }, 'core install': { hang: true } });
    const installing = b.tools.installPack('arduino:samd');
    await expect.poll(() => b.pids().catch(() => []), { timeout: 10_000 }).toHaveLength(2);
    const pids = await b.pids();
    expect(await b.tools.build(BLINK, 'arduino:avr:uno')).toMatchObject({ ok: false, reason: 'failed', text: expect.stringContaining('still downloading') });
    expect(await b.tools.installLibrary('Servo')).toMatchObject({ ok: false, text: expect.stringContaining('still downloading') });
    b.tools.stop();
    expect(await installing).toMatchObject({ ok: false, text: expect.stringContaining('Stopped') });
    await expect.poll(() => pids.map(alive)).toEqual([false, false]);
  });

  it('removing is not stopped half way', async () => {
    await b.plan({ 'core search': { out: SEARCH }, 'core uninstall': { out: 'Platform arduino:avr@1.8.8 uninstalled\n', after: 300 } });
    const removing = b.tools.removePack('arduino:avr');
    await expect.poll(async () => (await b.calls()).some((call) => call.args.includes('uninstall')), { timeout: 10_000 }).toBe(true);
    b.tools.stop();
    expect(await removing).toEqual({ ok: true });
  });
});

describe('libraries', () => {
  const LIST = {
    installed_libraries: [
      { library: { name: 'Servo', author: 'Michael Margolis, Arduino', sentence: 'Controls servo motors.', version: '1.2.2', location: 'user' }, release: { version: '1.3.0' } },
      { library: { name: 'EEPROM', author: 'Arduino', sentence: 'Inside the pack.', version: '2.0', location: 'platform' } },
    ],
  };
  const FOUND = {
    libraries: [
      { name: 'Servo', latest: { author: 'Michael Margolis, Arduino', version: '1.3.0', sentence: 'Controls servo motors.' } },
      { name: 'ServoEasing', latest: { author: 'Armin', version: '3.4.0', sentence: 'Smooth servo movements.' } },
      { name: '', latest: { version: '1' } },
      ...Array.from({ length: 150 }, (_, i) => ({ name: `Lib${i}`, latest: { author: 'x', version: '1.0.0', sentence: '' } })),
    ],
    status: 'success',
  };

  it('lists what the user installed, and finds others in the stored list', async () => {
    await b.plan({ 'lib list': { out: LIST }, 'lib search': { out: FOUND } });
    expect(await b.tools.libraries('')).toEqual([{ name: 'Servo', author: 'Michael Margolis, Arduino', about: 'Controls servo motors.', installed: '1.2.2', newest: '1.3.0' }]);
    const found = await b.tools.libraries(' servo ');
    expect(found).toHaveLength(100);
    expect(found.slice(0, 2)).toEqual([
      { name: 'Servo', author: 'Michael Margolis, Arduino', about: 'Controls servo motors.', installed: '1.2.2', newest: '1.3.0' },
      { name: 'ServoEasing', author: 'Armin', about: 'Smooth servo movements.', installed: null, newest: '3.4.0' },
    ]);
    const search = (await b.calls()).find((call) => call.args.includes('search'))!;
    expect(search.args.slice(2)).toEqual(['lib', '--json', 'search', '--omit-releases-details', '--', 'servo']);
    expect(search.env.ARDUINO_NETWORK_PROXY).toBe('http://127.0.0.1:9');
  });

  it('a search text can never become an option', async () => {
    await b.plan({ 'lib list': { out: LIST }, 'lib search': { out: FOUND } });
    await b.tools.libraries('--additional-urls=https://evil.example');
    const search = (await b.calls()).find((call) => call.args.includes('search'))!;
    expect(search.args.slice(-2)).toEqual(['--', '--additional-urls=https://evil.example']);
    await expect(b.tools.libraries('a\nb')).rejects.toThrow('cannot be searched');
    await expect(b.tools.libraries('x'.repeat(101))).rejects.toThrow('cannot be searched');
    await expect(b.tools.libraries(5 as unknown as string)).rejects.toThrow('cannot be searched');
  });

  it('says so when the list was never downloaded', async () => {
    await b.plan({ 'lib list': { out: { installed_libraries: [] } }, 'lib search': { out: { error: 'Error updating library index: …' }, code: 1 } });
    await expect(b.tools.libraries('servo')).rejects.toThrow('The list of libraries is not on this computer yet');
  });

  it('installs and removes by name only', async () => {
    await b.plan({ 'lib list': { out: LIST }, 'lib install': { out: 'Downloading Servo@1.3.0...\n\rServo@1.3.0 0 B / 130.45 KiB    0.00%\rServo@1.3.0 downloaded\nInstalled Servo@1.3.0\n' }, 'lib uninstall': { out: 'Uninstalling [Servo@1.3.0]...\n' } });
    await writeFile(join(b.home, 'data', 'library_index.json'), '{}');
    expect(await b.tools.installLibrary('Servo')).toEqual({ ok: true });
    expect(await b.tools.removeLibrary('Servo')).toEqual({ ok: true });
    expect(await b.tools.removeLibrary('EEPROM')).toEqual({ ok: false, text: 'That library is not installed.' });
    const calls = (await b.calls()).filter((call) => call.args.includes('install') || call.args.includes('uninstall'));
    expect(calls.map((call) => [call.args.slice(2), call.env.ARDUINO_NETWORK_PROXY])).toEqual([
      [['lib', 'install', '--no-color', '--', 'Servo'], undefined],
      [['lib', 'uninstall', '--no-color', '--', 'Servo'], 'http://127.0.0.1:9'],
    ]);
    for (const name of ['--git-url', 'Servo@1.0.0', 'https://github.com/x/y.git', '../x', 'a/b', ' Servo', 'Servo ', '', 'x'.repeat(101), 'a;b', 7]) {
      expect(await b.tools.installLibrary(name as string)).toEqual({ ok: false, text: 'That is not the name of a library.' });
    }
    expect((await b.calls()).filter((call) => call.args.includes('install'))).toHaveLength(1);
  });

  it('reads the words when arduino-cli fails without an error code', async () => {
    await b.plan({ 'lib install': { out: "Error installing No Such: Library 'No Such@latest' not found\n", code: 0 } });
    await writeFile(join(b.home, 'data', 'library_index.json'), '{}');
    expect(await b.tools.installLibrary('No Such')).toEqual({ ok: false, text: "Error installing No Such: Library 'No Such@latest' not found" });
  });
});

it('getTools fetches the lists when arduino-cli is already there', async () => {
  await b.plan({ 'core update-index': { out: 'Downloading index: package_index.tar.bz2 downloaded\n' }, 'lib update-index': { out: 'Downloading index: library_index.tar.bz2 downloaded\n' } });
  expect(await b.tools.getTools()).toEqual({ ok: true });
  const calls = (await b.calls()).filter((call) => call.args.includes('update-index'));
  expect(calls.map((call) => call.args.slice(2))).toEqual([['core', 'update-index', '--no-color'], ['lib', 'update-index', '--no-color']]);
  for (const call of calls) expect(Object.keys(call.env)).not.toContain('ARDUINO_NETWORK_PROXY');
});

it('reads a download line of arduino-cli', () => {
  expect(progressOf('arduino:avr-gcc@7.3.0-atmel3.6.1-arduino7 12.30 MiB / 35.89 MiB   34.27%')).toEqual({ type: 'progress', text: 'arduino:avr-gcc@7.3.0-atmel3.6.1-arduino7', share: 0.3427 });
  expect(progressOf('Downloading index: library_index.tar.bz2 0 B / 4.66 MiB    0.00%')).toEqual({ type: 'progress', text: 'Downloading index: library_index.tar.bz2', share: 0 });
  expect(progressOf('Installing Servo@1.3.0...')).toEqual({ type: 'progress', text: 'Installing Servo@1.3.0...', share: null });
  expect(progressOf('   ')).toBeUndefined();
});

it('reads which USB numbers a board has', () => {
  const boards = usbBoardsIn('uno.name=Arduino UNO\nuno.vid.0=0x2341\nuno.pid.0=0x0043\nuno.vid.1=0x2A03\nuno.pid.1=0x0043\nuno.upload_port.0.vid=0x9999\nnano.name=Arduino Nano\nmega.vid.0=0x2341\nmega.pid.0=zz\n# uno.vid.9=0x1\n', 'arduino:avr');
  expect(boards).toEqual([
    { vid: 0x2341, pid: 0x0043, board: 'arduino:avr:uno', name: 'Arduino UNO' },
    { vid: 0x2a03, pid: 0x0043, board: 'arduino:avr:uno', name: 'Arduino UNO' },
  ]);
});

it('checks names', () => {
  expect(['arduino:avr', 'esp32:esp32', 'a_b:c-d.e'].every(isPackId)).toBe(true);
  expect(['arduino', 'a:b:c', '-a:b', 'a:-b', 'a:b ', 'a b:c', '', null].some(isPackId)).toBe(false);
  expect(['Servo', 'Adafruit NeoPixel', 'U8g2', 'A', 'DHT sensor library', 'ArduinoJson'].every(isLibraryName)).toBe(true);
  expect(['-x', ' x', 'x ', 'a@1', 'a/b', '', 'a\tb', null].some(isLibraryName)).toBe(false);
  expect(isSearch('servo motor')).toBe(true);
  expect(isSearch('a\u0000b')).toBe(false);
});
