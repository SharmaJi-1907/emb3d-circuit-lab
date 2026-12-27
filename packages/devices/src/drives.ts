// A Raspberry Pi Pico that waits for a new program shows itself as a small drive, and takes the program as a file. The
// drive is known by the paper it carries, INFO_UF2.TXT (https://github.com/microsoft/uf2, "Files exposed by bootloaders").
// Tested with folders that look like the drive. Not yet tried on a real board.
import { randomBytes } from 'node:crypto';
import { lstat, open, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { uf2Problem } from '@anu/build';
import type { Outcome } from '@anu/contract';

const PAPER = 'INFO_UF2.TXT';
/** What the chip RP2040 writes on it: read from its boot program (pico-bootrom-rp2040, b2) on 2026-12-27. */
const PICO = /^Board-ID: RPI-RP2\s*$/m;
const GONE_MS = 20_000;
const LOOK_MS = 200;

/** Every place where a small drive could be. */
export type Roots = () => Promise<readonly string[]>;

/** The drives of the type a Pico has, out of Linux's list of what is mounted where. A space in a name is written `\040` there. */
export const drivesIn = (mounts: string): string[] =>
  mounts.split('\n').flatMap((line) => {
    const [, place, type] = line.split(' ');
    return place !== undefined && type === 'vfat' && !/^\/(boot|efi)(\/|$)/.test(place) ? [place.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, 8)))] : [];
  });

/** A and B are old floppy drives: asking for them makes a noise. C is the system's. */
const LETTERS = [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`);

export const rootsOf = (platform: NodeJS.Platform): Roots => {
  if (platform === 'win32') return async () => LETTERS;
  if (platform === 'linux') return async () => drivesIn(await readFile('/proc/mounts', 'utf8').catch(() => ''));
  return async () => [];
};

async function isPico(root: string): Promise<boolean> {
  const paper = await open(join(root, PAPER), 'r').catch(() => undefined);
  if (!paper) return false;
  try {
    const { buffer, bytesRead } = await paper.read(Buffer.alloc(1024), 0, 1024, 0);
    return PICO.test(buffer.toString('latin1', 0, bytesRead));
  } catch {
    return false;
  } finally {
    await paper.close().catch(() => {});
  }
}

export const isDriveId = (id: unknown): id is string => typeof id === 'string' && /^drive-[0-9a-f]{16}$/.test(id);

export class Drives {
  private readonly roots: Roots;
  /** The window never learns where a drive is: it gets a ticket, which stays the same while the drive is there. */
  private tickets = new Map<string, string>();

  constructor(roots: Roots) {
    this.roots = roots;
  }

  /** The tickets of the boards that are waiting now. */
  async look(): Promise<string[]> {
    const roots = await this.roots();
    const waiting = (await Promise.all(roots.map(async (root) => ((await isPico(root)) ? [root] : [])))).flat();
    this.tickets = new Map(waiting.map((root) => [root, this.tickets.get(root) ?? `drive-${randomBytes(8).toString('hex')}`]));
    return [...this.tickets.values()];
  }

  /** Gives the board its program. It has taken it when its drive goes away: then it restarts with the program. */
  async write(ticket: string, bytes: Uint8Array, goneMs = GONE_MS): Promise<Outcome> {
    const problem = uf2Problem(bytes);
    if (problem !== undefined) return { ok: false, text: `The program was not copied. ${problem}` };
    await this.look();
    const root = [...this.tickets].find(([, id]) => id === ticket)?.[0];
    if (root === undefined) return { ok: false, text: 'The drive of the board is no longer there. Hold BOOTSEL and plug the board in again.' };
    let written = 0;
    try {
      const place = join(root, 'ANU.UF2');
      // A real board has no such file. One that is a link would lead the program to another file of this computer.
      const there = await lstat(place).catch(() => undefined);
      if (there && !there.isFile()) return { ok: false, text: 'There is something else called ANU.UF2 on that drive, so it is not a board that waits. Nothing was copied.' };
      if (there) await rm(place);
      const file = await open(place, 'wx');
      try {
        while (written < bytes.length) written += (await file.write(bytes, written, Math.min(64 * 1024, bytes.length - written))).bytesWritten;
        await file.sync();
      } finally {
        await file.close();
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return { ok: false, text: 'Anu may not write to the drive of the board. Open the drive once in your file manager, and try again.' };
      if (code === 'ENOSPC') return { ok: false, text: 'The program is too big for the drive of the board.' };
      // The board restarts the moment it has the last piece, often before the system has said that all is written.
      if (written < bytes.length) return { ok: false, text: 'The program was not copied to the end. Hold BOOTSEL, plug the board in again, and try once more.' };
    }
    for (const last = Date.now() + goneMs; Date.now() < last; ) {
      if (!(await isPico(root))) return { ok: true };
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
    }
    return { ok: false, text: 'The program was copied, but the board did not restart with it. Pull the cable out, put it back in, and look whether the program runs.' };
  }
}
