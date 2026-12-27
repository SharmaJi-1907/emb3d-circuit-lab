// Putting MicroPython, or a built program, on a pretend board. Not one of these tests has seen a real board.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bench, sketchOf, type Bench } from '@anu/build/testing';
import type { Fetch } from '@anu/build';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Devices, drivesIn, FIRMWARE, type KnownFirmware, type System } from '../src/index.ts';
import { fakeLine, plug, type FakeLine } from './bench.ts';

/** A UF2 file for the RP2040 with this many blocks. */
function uf2(count: number, family = 0xe48bff56): Uint8Array {
  const bytes = Buffer.alloc(count * 512);
  for (let n = 0; n < count; n++)
    for (const [at, value] of [[0, 0x0a324655], [4, 0x9e5d5157], [8, 0x2000], [12, 0x10000000 + n * 256], [16, 256], [20, n], [24, count], [28, family], [508, 0x0ab16f30]] as const) bytes.writeUInt32LE(value, n * 512 + at);
  return new Uint8Array(bytes);
}
const esp = new Uint8Array(40_000).map((_, i) => (i * 7919) % 251);
esp[0] = 0xe9;

let b: Bench;
let line: FakeLine;
let devices: Devices;
let system: System;
let roots: string[];
let served: Map<string, Uint8Array>;
let asked: string[];
let known: KnownFirmware[];

beforeEach(async () => {
  served = new Map();
  asked = [];
  const fetch: Fetch = async (url) => {
    asked.push(url);
    const bytes = served.get(url);
    return bytes ? new Response(new Uint8Array(bytes)) : new Response('', { status: 404 });
  };
  b = await bench({ fetch });
  system = { sys: join(b.home, 'sys'), dev: join(b.home, 'dev'), rules: join(b.home, 'rules.d') };
  await mkdir(system.dev, { recursive: true });
  await plug(system, '1-2', '10c4', 'ea60', 'ttyUSB0');
  line = await fakeLine(b.home);
  await line.plan({ board: 'esp' });
  roots = [];
  // The real list, with small files in place of the real ones.
  known = FIRMWARE.map((firmware) => {
    const bytes = firmware.by === 'drive' ? uf2(6) : esp;
    served.set(firmware.file.url, bytes);
    return { ...firmware, download: bytes.length, file: { ...firmware.file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } };
  });
  devices = new Devices({ tools: b.tools, tell: (event) => b.events.push(event), system, platform: 'linux', roots: async () => roots, firmware: known });
});
afterEach(async () => {
  await devices.close();
  await b.close();
});

/** A folder that looks like the drive of a waiting Pico, and goes away when a file has been put on it, as the drive does. */
async function drive(name = 'RPI-RP2', paper = 'UF2 Bootloader v3.0\nModel: Raspberry Pi RP2\nBoard-ID: RPI-RP2\n'): Promise<string> {
  const root = join(b.home, name);
  await mkdir(root);
  await writeFile(join(root, 'INFO_UF2.TXT'), paper);
  roots.push(root);
  return root;
}
/** Takes the file as the chip does: when it is whole, the drive goes away. */
function takes(root: string, size: number): Promise<Buffer> {
  return expect
    .poll(() => readFile(join(root, 'ANU.UF2')).then((file) => file.length, () => 0), { timeout: 5000 })
    .toBe(size)
    .then(async () => {
      const file = await readFile(join(root, 'ANU.UF2'));
      await rm(join(root, 'INFO_UF2.TXT'));
      return file;
    });
}
const waiting = async (): Promise<string> => (await devices.ports()).find((port) => port.drive)!.id;

describe('the list of firmware', () => {
  it('comes from micropython.org only, with a size and a checksum for each', () => {
    for (const { file, download, by, chip } of FIRMWARE) {
      expect(file.url).toMatch(/^https:\/\/micropython\.org\/resources\/firmware\/[A-Z0-9_]+-\d{8}-v[\d.]+\.(bin|uf2)$/);
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBe(download);
      expect(chip === undefined).toBe(by === 'drive');
    }
  });

  it('tells the window neither the address nor the checksum', () => {
    expect(Object.keys(devices.firmware()[0]!).sort()).toEqual(['boards', 'by', 'download', 'id', 'name', 'version']);
  });
});

describe('an ESP board', () => {
  it('is emptied and written, checked, and started again', async () => {
    expect(await devices.installFirmware('ESP32_GENERIC', 'ttyUSB0')).toEqual({ ok: true });
    expect(new Uint8Array(await line.file('flash.bin'))).toEqual(esp);
    const heard = await line.heard();
    expect(heard).toContainEqual({ at: 0x1000 });
    expect(heard).toContainEqual({ op: 0xd0 });
    expect(heard).toContain('CONFIGURE baudrate 460800');
    expect(heard.filter((what) => what === 'waits for a program' || what === 'starts its program').at(-1)).toBe('starts its program');
    expect(asked).toEqual([known.find((f) => f.id === 'ESP32_GENERIC')!.file.url]);
    expect(b.events).toContainEqual({ type: 'progress', text: 'Writing MicroPython to the board. Do not unplug it.', share: 1 });
    expect(devices.uploading).toBe(false);
  }, 30_000);

  it('is not touched when it has another chip', async () => {
    expect(await devices.installFirmware('ESP32_GENERIC_S3', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('The chip on this board is an ESP32, and this MicroPython is for the ESP32-S3. Nothing was written.') });
    expect((await line.heard()).some((what) => JSON.stringify(what) === '{"op":208}')).toBe(false);
  }, 30_000);

  it('that does not answer: says which button to hold', async () => {
    await line.plan({ board: 'esp', stubborn: true });
    expect(await devices.installFirmware('ESP32_GENERIC', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('Hold the button BOOT') });
  }, 60_000);

  it('that is pulled out while it is written: says that it can be tried again', async () => {
    await line.plan({ board: 'esp', breaks: true });
    expect(await devices.installFirmware('ESP32_GENERIC', 'ttyUSB0')).toMatchObject({ ok: false, text: expect.stringContaining('It is not broken: try again.') });
  }, 60_000);
});

describe('a download that is not right', () => {
  it.each([
    ['another file', new Uint8Array(40_000)],
    ['a shorter file', new Uint8Array(100)],
    ['a longer file', new Uint8Array(50_000)],
  ])('never reaches the board: %s', async (_, bytes) => {
    served.set(known.find((f) => f.id === 'ESP32_GENERIC')!.file.url, bytes);
    expect(await devices.installFirmware('ESP32_GENERIC', 'ttyUSB0')).toMatchObject({ ok: false });
    expect(await line.heard()).toEqual([]);
  });

  it('is not started for a board that is not there, or for the wrong kind of place', async () => {
    await drive();
    for (const [id, place] of [['ESP32_GENERIC', 'ttyUSB4'], ['ESP32_GENERIC', await waiting()], ['RPI_PICO', 'ttyUSB0'], ['NOTHING', 'ttyUSB0'], ['RPI_PICO', roots[0]!]]) expect(await devices.installFirmware(id!, place!), `${id} ${place}`).toMatchObject({ ok: false });
    expect(asked).toEqual([]);
  });
});

describe('a Raspberry Pi Pico that waits as a drive', () => {
  it('never writes through a link to another file of this computer', async () => {
    const root = await drive();
    const precious = join(b.home, 'precious.txt');
    await writeFile(precious, 'mine');
    await symlink(precious, join(root, 'ANU.UF2'));
    expect(await devices.installFirmware('RPI_PICO', await waiting())).toMatchObject({ ok: false, text: expect.stringContaining('something else called ANU.UF2') });
    expect(await readFile(precious, 'utf8')).toBe('mine');
  });

  it('is found by what its drive says, and is named by a ticket', async () => {
    await drive('usb stick', 'just a file\n');
    await drive('other', 'UF2 Bootloader v3.0\nBoard-ID: RP2350\n');
    expect((await devices.ports()).filter((port) => port.drive)).toEqual([]);
    const root = await drive();
    const [port] = (await devices.ports()).filter((p) => p.drive);
    expect(port).toEqual({ id: expect.stringMatching(/^drive-[0-9a-f]{16}$/), name: 'Raspberry Pi Pico, waiting for a program (drive RPI-RP2)', board: 'arduino:mbed_rp2040:pico', drive: true });
    expect(JSON.stringify(port)).not.toContain(root);
    expect(await waiting()).toBe(port!.id);
    expect(await devices.examine(port!.id, 'arduino:mbed_rp2040:pico')).toMatchObject([{ check: 'cable', state: 'ok' }]);
  });

  it('takes MicroPython', async () => {
    const root = await drive();
    const [outcome, file] = await Promise.all([devices.installFirmware('RPI_PICO', await waiting()), takes(root, 6 * 512)]);
    expect(outcome).toEqual({ ok: true });
    expect(new Uint8Array(file)).toEqual(uf2(6));
  });

  it('takes the program of the last build', async () => {
    const root = await drive();
    await b.plan({ compile: { out: { success: true, builder_result: {} } } });
    const built = await b.tools.build(sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' }), 'arduino:mbed_rp2040:pico');
    if (!built.ok) throw new Error(built.text);
    const upload = async (): ReturnType<Devices['upload']> => devices.upload(built.program, 'arduino:mbed_rp2040:pico', await waiting());
    expect(await upload()).toMatchObject({ ok: false, text: expect.stringContaining('made no program for this board') });
    const program = join(b.tools.programFolder(built.program, 'arduino:mbed_rp2040:pico')!, 'sketch.ino.uf2');
    await writeFile(program, uf2(3, 0x12345678));
    expect(await upload()).toEqual({ ok: false, text: 'The program was not copied. The file is for another chip.' });
    await writeFile(program, uf2(3));
    const [outcome] = await Promise.all([upload(), takes(root, 3 * 512)]);
    expect(outcome).toEqual({ ok: true });
    // arduino-cli had no part in it.
    expect((await b.calls()).some((call) => call.args.includes('upload'))).toBe(false);
  });

  it('that has gone away is said to be gone', async () => {
    const root = await drive();
    const id = await waiting();
    await rm(root, { recursive: true });
    expect(await devices.installFirmware('RPI_PICO', id)).toMatchObject({ ok: false, text: expect.stringContaining('no longer there') });
    expect(await devices.runPython(sketchOf({ 'main.py': '' }), id)).toMatchObject({ ok: false, text: expect.stringContaining('Put MicroPython on it first') });
  });

  it('is looked for on small drives only, with their names as they are', () => {
    expect(drivesIn('proc /proc proc rw 0 0\n/dev/sda1 /boot/efi vfat rw 0 0\n/dev/sdb1 /media/ada/RPI-RP2 vfat rw 0 0\n/dev/sdc1 /run/media/ada/MY\\040STICK vfat rw 0 0\n/dev/sda2 / ext4 rw 0 0\n')).toEqual(['/media/ada/RPI-RP2', '/run/media/ada/MY STICK']);
  });
});
