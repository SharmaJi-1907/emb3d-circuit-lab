// What the window may ask about code, checked before anything is done with it. The window is sandboxed, but a fault
// in it must still not be able to start a program with arguments of its choosing, or learn where things are.
import type { BoardId, BuildResult, CodeEvent, Firmware, Outcome } from '@anu/contract';
import { isBoard, type Tools } from '@anu/build';
import type { Devices } from '@anu/devices';
import { isSketchName, MAX_SKETCH_FILES } from '@anu/document';
import type { Trust } from './trust.ts';

export interface CodeParts {
  readonly tools: Tools;
  readonly devices: Devices;
  readonly trust: Trust;
  /** Asks the user, in a dialog of the main process, whether they trust the project in the folder with this name. */
  readonly askTrust: (folder: string) => Promise<boolean>;
  /** Asks the user, in a dialog of the main process, whether this firmware may take the place of all that is on the board there. */
  readonly askErase: (firmware: Firmware, place: string) => Promise<boolean>;
  /** Takes real paths out of a text. */
  readonly hide: (text: string) => string;
}

const MAX_TYPED = 64 * 1024;
const NOT_TRUSTED = 'Not built. Anu builds this project only after you say that you trust it.';
const NOT_SENT = 'Not sent. Anu puts this project on a board only after you say that you trust it.';

const NO_PLACE = 'Nothing was written: that board is not there. Was it unplugged?';

/** The code files as the window sent them, or undefined when that is not what it sent. The sizes are checked by the build. */
export function sketchOf(value: unknown): Map<string, string> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const entries = Object.entries(value);
  if (entries.length > MAX_SKETCH_FILES || !entries.every(([name, text]) => isSketchName(name) && typeof text === 'string')) return undefined;
  return new Map(entries as [string, string][]);
}

/** Makes every text in an answer free of real paths, whatever arduino-cli or a compiler put into it. */
export function cleaned<T>(value: T, hide: (text: string) => string): T {
  if (typeof value === 'string') return hide(value) as T;
  if (Array.isArray(value)) return value.map((item) => cleaned(item, hide)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleaned(item, hide)])) as T;
}

/** The program and what the board says are not ours to change. */
export const cleanedEvent = (event: CodeEvent, hide: (text: string) => string): CodeEvent => (event.type === 'serial' ? event : cleaned(event, hide));

const text = (value: unknown, most = 200): string | undefined => (typeof value === 'string' && value.length <= most ? value : undefined);
const refused: Outcome = { ok: false, text: 'Anu did not understand that request.' };

/** One function for each thing the window may ask, by the name the bridge calls it. Each checks its own arguments. */
export function codeCalls(parts: CodeParts): Readonly<Record<string, (...args: unknown[]) => Promise<unknown>>> {
  const { tools, devices, trust, askTrust, askErase, hide } = parts;
  const clean = <T>(answer: Promise<T>): Promise<T> => answer.then((value) => cleaned(value, hide));
  /** One question at a time, also when two builds are asked for at once. */
  let asking: Promise<boolean> | undefined;
  const ask = async (): Promise<boolean> => {
    const doubted = await trust.doubted();
    if (doubted === undefined) return true;
    if (!(await askTrust(doubted))) return false;
    await trust.trustIt();
    return true;
  };
  const trusted = (): Promise<boolean> => (asking ??= ask().finally(() => (asking = undefined)));
  const python = async (files: unknown, port: unknown, work: (files: Map<string, string>, port: string) => Promise<Outcome>): Promise<Outcome> => {
    const own = sketchOf(files);
    const id = text(port);
    if (!own || id === undefined) return refused;
    // A board with a USB port of its own can be a keyboard to this computer, and type anything.
    if (!(await trusted())) return { ok: false, text: NOT_SENT };
    return clean(work(own, id));
  };
  let erasing = false;
  /** Writing firmware deletes what is on the board, so the window's word that the user wants it is not enough. */
  const install = async (id: string, port: string): Promise<Outcome> => {
    const firmware = devices.firmware().find((f) => f.id === id);
    const place = async (): Promise<string | undefined> => (await devices.ports()).find((p) => p.id === port)?.name;
    const name = firmware && (await place());
    if (!firmware || name === undefined) return { ok: false, text: NO_PLACE };
    if (erasing) return { ok: false, text: 'Anu has already asked about this. Answer that question first.' };
    erasing = true;
    try {
      if (!(await askErase(firmware, name))) return { ok: false, text: 'Nothing was written. The board is as it was.' };
      // The question can stand there for long, and the yes was for this board only.
      if ((await place()) !== name) return { ok: false, text: NO_PLACE };
      return await devices.installFirmware(id, port);
    } finally {
      erasing = false;
    }
  };
  const calls: Record<string, (...args: unknown[]) => Promise<unknown>> = {
    tools: () => tools.tools(),
    getTools: () => clean(tools.getTools()),
    async build(sketch, board, options): Promise<BuildResult> {
      const files = sketchOf(sketch);
      if (!files || !isBoard(board)) return { ok: false, reason: 'failed', issues: [], text: 'Anu did not understand what to build.' };
      if (!(await trusted())) return { ok: false, reason: 'stopped', issues: [], text: NOT_TRUSTED };
      // The one thing the window may choose about a build: for the debugger or not. Anything else it sends is not looked at.
      const debug = typeof options === 'object' && options !== null && (options as { readonly debug?: unknown }).debug === true;
      const result = await tools.build(files, board, { debug });
      // Not the program itself: it is the bytes for the board.
      if (!result.ok) return cleaned(result, hide);
      const { hex, uf2, ...rest } = result;
      return { ...cleaned(rest, hide), hex, ...(uf2 ? { uf2 } : {}) };
    },
    async stop() {
      tools.stop();
    },
    packs: () => clean(tools.packs()),
    installPack: async (id) => (text(id) === undefined ? refused : clean(tools.installPack(id as string))),
    removePack: async (id) => (text(id) === undefined ? refused : clean(tools.removePack(id as string))),
    libraries: (search) => clean(tools.libraries(text(search) ?? '\u0000')),
    installLibrary: async (name) => (text(name) === undefined ? refused : clean(tools.installLibrary(name as string))),
    removeLibrary: async (name) => (text(name) === undefined ? refused : clean(tools.removeLibrary(name as string))),
    ports: () => devices.ports(),
    upload: async (program, board, port) => (text(program) === undefined || text(port) === undefined || !isBoard(board) ? refused : clean(devices.upload(program as string, board, port as string))),
    examine: (port, board) => clean(devices.examine(port === null ? null : (text(port) ?? '\u0000'), (isBoard(board) ? board : '') as BoardId)),
    openSerial: async (port, baud) => (text(port) === undefined || typeof baud !== 'number' ? refused : clean(devices.openSerial(port as string, baud))),
    async writeSerial(typed) {
      const what = text(typed, MAX_TYPED);
      if (what !== undefined) devices.writeSerial(what);
    },
    closeSerial: () => devices.closeSerial(),
    runPython: (files, port) => python(files, port, (own, id) => devices.runPython(own, id)),
    savePython: (files, port) => python(files, port, (own, id) => devices.savePython(own, id)),
    stopPython: () => clean(devices.stopPython()),
    firmware: async () => devices.firmware(),
    installFirmware: async (id, port) => (text(id) === undefined || text(port) === undefined ? refused : clean(install(id as string, port as string))),
  };
  return calls;
}
