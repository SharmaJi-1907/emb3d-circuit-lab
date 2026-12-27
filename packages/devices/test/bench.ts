// A computer with pretend boards for the tests of the real-board half.
import { copyFile, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { System } from '../src/index.ts';

/** Plugs a pretend USB device into the pretend computer, as Linux shows one in /sys and /dev. */
export async function plug(system: System, bus: string, vid: string, pid: string, port?: string, product = ''): Promise<void> {
  const device = join(system.sys, 'devices', 'usb1', bus);
  await mkdir(device, { recursive: true });
  await writeFile(join(device, 'idVendor'), `${vid}\n`);
  await writeFile(join(device, 'idProduct'), `${pid}\n`);
  if (product) await writeFile(join(device, 'product'), `${product}\n`);
  await mkdir(join(system.sys, 'bus', 'usb', 'devices'), { recursive: true });
  await symlink(device, join(system.sys, 'bus', 'usb', 'devices', bus));
  if (!port) return;
  // An ACM port hangs straight on the USB interface, a USB-serial chip one folder deeper.
  const inside = port.startsWith('ttyACM') ? join(device, `${bus}:1.0`) : join(device, `${bus}:1.0`, port);
  await mkdir(join(inside, 'tty', port), { recursive: true });
  await symlink(inside, join(inside, 'tty', port, 'device'));
  await mkdir(join(system.sys, 'class', 'tty'), { recursive: true });
  await symlink(join(inside, 'tty', port), join(system.sys, 'class', 'tty', port));
  await writeFile(join(system.dev, port), '');
}
export const unplug = async (system: System, bus: string, port: string): Promise<void> => {
  await rm(join(system.sys, 'class', 'tty', port));
  await rm(join(system.sys, 'bus', 'usb', 'devices', bus));
  await rm(join(system.dev, port));
};

export interface FakeLine {
  plan(plan: Record<string, unknown>): Promise<void>;
  /** What the helper was told, and what the pretend board noted. */
  heard(): Promise<readonly unknown[]>;
  file(name: string): Promise<Buffer>;
}

/** Puts the pretend serial-monitor helper where arduino-cli keeps the real one. */
export async function fakeLine(home: string): Promise<FakeLine> {
  const folder = join(home, 'data', 'packages', 'builtin', 'tools', 'serial-monitor', '0.15.0');
  await mkdir(folder, { recursive: true });
  await copyFile(join(import.meta.dirname, 'fake-monitor.mjs'), join(folder, 'serial-monitor'));
  // A script without an ending is read as an ES module only when a package.json says so.
  await writeFile(join(folder, 'package.json'), '{"type":"module"}');
  return {
    plan: (plan) => writeFile(join(folder, 'plan.json'), JSON.stringify(plan)),
    heard: async () => (await readFile(join(folder, 'heard.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line) as unknown),
    file: (name) => readFile(join(folder, name)),
  };
}
