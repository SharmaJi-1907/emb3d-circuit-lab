// Which boards are plugged in. On Linux this only reads /sys and /dev: no port is ever opened to find out, because
// opening a port restarts most boards.
import { access, constants, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Cli } from '@anu/build';

/** Where the system shows its devices. Tests give folders of their own. */
export interface System {
  readonly sys: string;
  readonly dev: string;
  /** The rules that say which program gets a device that is plugged in. */
  readonly rules: string;
}
export const LINUX: System = { sys: '/sys', dev: '/dev', rules: '/usr/lib/udev/rules.d' };

export interface UsbDevice {
  readonly vid: number;
  readonly pid: number;
  /** What the device calls itself. It comes from the device, so only plain characters are kept. */
  readonly product: string;
  /** Its place in /sys, to tell two of the same kind apart. */
  readonly place: string;
}

export interface UsbPort extends UsbDevice {
  /** The system's name for the port, such as `ttyUSB0`. This is the `Port.id` of the contract. */
  readonly id: string;
  /** The device file, such as `/dev/ttyUSB0`. */
  readonly path: string;
}

/** Serial ports that USB devices make. The computer's own old serial ports (ttyS0…) are not boards. */
const PORT = /^tty(USB|ACM)\d{1,3}$/;
const WINDOWS_PORT = /^COM[1-9]\d{0,2}$/;
export const isPortId = (id: unknown): id is string => typeof id === 'string' && (PORT.test(id) || WINDOWS_PORT.test(id));

const plain = (text: string): string => text.replace(/[^A-Za-z0-9 ._+()/-]/g, '').trim().slice(0, 40);
const hex = (text: string | undefined): number | undefined => (text !== undefined && /^[0-9a-fA-F]{4}\s*$/.test(text) ? Number.parseInt(text, 16) : undefined);
const read = (path: string): Promise<string | undefined> => readFile(path, 'utf8').then((text) => text.slice(0, 200), () => undefined);

async function deviceAt(place: string): Promise<UsbDevice | undefined> {
  const [vid, pid] = [hex(await read(join(place, 'idVendor'))), hex(await read(join(place, 'idProduct')))];
  return vid === undefined || pid === undefined ? undefined : { vid, pid, product: plain((await read(join(place, 'product'))) ?? ''), place };
}

export async function usbPorts(system: System = LINUX): Promise<UsbPort[]> {
  const ports: UsbPort[] = [];
  const names = await readdir(join(system.sys, 'class', 'tty')).catch(() => [] as string[]);
  for (const id of names.filter((name) => PORT.test(name)).sort((p, q) => p.localeCompare(q, 'en', { numeric: true }))) {
    const path = join(system.dev, id);
    if (!(await stat(path).then(() => true, () => false))) continue;
    // The port's place lies a few folders inside the place of the USB device it belongs to.
    let place = await realpath(join(system.sys, 'class', 'tty', id, 'device')).catch(() => undefined);
    for (let up = 0; place !== undefined && up < 6 && place.startsWith(system.sys); up++, place = dirname(place)) {
      const device = await deviceAt(place);
      if (!device) continue;
      ports.push({ ...device, id, path });
      break;
    }
  }
  return ports;
}

/**
 * The same on Windows, where a port has no file to look at: arduino-cli asks Windows for its list, and opens none. Its
 * answer is that of `board list --json` of arduino-cli 1.5.1. Tested with a made-up answer, not yet on Windows.
 */
export async function windowsPorts(cli: Pick<Cli, 'json'>): Promise<UsbPort[]> {
  const found = (await cli.json(['board', 'list']))?.json?.detected_ports;
  if (!Array.isArray(found)) return [];
  const ports = found.flatMap((entry: unknown): UsbPort[] => {
    const port = (entry as { port?: { address?: unknown; protocol?: unknown; properties?: Readonly<Record<string, unknown>> } } | null)?.port;
    const number = (value: unknown): number | undefined => (typeof value === 'string' ? hex(value.replace(/^0x/i, '')) : undefined);
    const [vid, pid] = [number(port?.properties?.vid), number(port?.properties?.pid)];
    // Without USB numbers it is one of the computer's own ports, or a Bluetooth one.
    if (port?.protocol !== 'serial' || typeof port.address !== 'string' || !WINDOWS_PORT.test(port.address) || vid === undefined || pid === undefined) return [];
    const serial = port.properties?.serialNumber;
    return [{ id: port.address, path: port.address, vid, pid, product: '', place: typeof serial === 'string' ? plain(serial) : '' }];
  });
  return ports.sort((p, q) => p.id.localeCompare(q.id, 'en', { numeric: true }));
}

/** Every USB device the computer sees, with or without a serial port. */
export async function usbDevices(system: System = LINUX): Promise<UsbDevice[]> {
  const devices: UsbDevice[] = [];
  const folder = join(system.sys, 'bus', 'usb', 'devices');
  for (const name of await readdir(folder).catch(() => [] as string[])) {
    const place = await realpath(join(folder, name)).catch(() => undefined);
    const device = place === undefined ? undefined : await deviceAt(place);
    if (device) devices.push(device);
  }
  return devices;
}

/**
 * Whether brltty, a program for braille displays, is installed and takes this device for itself, so that it gets no
 * serial port. Its rules name the devices as `1a86/7523/`; on Ubuntu 24.04 most lines are switched off with a `#`.
 */
export async function takenForBraille({ vid, pid }: UsbDevice, system: System = LINUX): Promise<boolean> {
  const name = `"${vid.toString(16)}/${pid.toString(16)}/`;
  for (const file of await readdir(system.rules).catch(() => [] as string[])) {
    if (!/brltty.*\.rules$/.test(file)) continue;
    const rules = await readFile(join(system.rules, file), 'utf8').catch(() => '');
    if (rules.split('\n').some((line) => line.startsWith('ENV{PRODUCT}==') && line.includes(name))) return true;
  }
  return false;
}

/** Whether this user may read and write the port. `unknown`: it could not be found out. */
export async function mayUse(port: UsbPort): Promise<'yes' | 'no' | 'unknown'> {
  try {
    await access(port.path, constants.R_OK | constants.W_OK);
    return 'yes';
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'EACCES' || code === 'EPERM' ? 'no' : 'unknown';
  }
}

/**
 * The chips that turn USB into a serial line on most boards that are not made by Arduino. Many different boards use
 * the same chip, so the chip does not say which board it is.
 * Sources: the device lists of the Linux drivers ch341, cp210x, ftdi_sio and pl2303 (`modinfo`, Linux 7.0, read on
 * 2026-12-27). The last two rows are from the makers' own papers (WCH's CH9102 datasheet, Espressif's "USB
 * Serial/JTAG Controller" page) and were not checked against a device.
 */
export const BRIDGES: readonly { readonly vid: number; readonly pid: number; readonly chip: string }[] = [
  { vid: 0x1a86, pid: 0x7523, chip: 'CH340' },
  { vid: 0x1a86, pid: 0x7522, chip: 'CH340' },
  { vid: 0x1a86, pid: 0x5523, chip: 'CH341' },
  { vid: 0x10c4, pid: 0xea60, chip: 'CP210x' },
  { vid: 0x0403, pid: 0x6001, chip: 'FT232' },
  { vid: 0x0403, pid: 0x6015, chip: 'FT231X' },
  { vid: 0x0403, pid: 0x6010, chip: 'FT2232' },
  { vid: 0x067b, pid: 0x2303, chip: 'PL2303' },
  { vid: 0x1a86, pid: 0x55d4, chip: 'CH9102' },
  { vid: 0x303a, pid: 0x1001, chip: 'the USB port inside an ESP32-S3 or ESP32-C3' },
];

export const bridgeOf = (device: { readonly vid: number; readonly pid: number }): string | undefined => BRIDGES.find((b) => b.vid === device.vid && b.pid === device.pid)?.chip;
