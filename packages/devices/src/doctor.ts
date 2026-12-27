// The connection doctor: why a board cannot be reached, looked at in the order that solves most problems first.
// It never opens the port and never talks to the board. What it cannot know it calls unknown.
import type { BoardId, Finding } from '@anu/contract';
import { bridgeOf, mayUse, takenForBraille, type System, type UsbDevice, type UsbPort } from './ports.ts';

/** What the last upload to a port said. The only time Anu talks to the chip is an upload, so this is all we know about it. */
export interface Evidence {
  readonly port: UsbPort;
  readonly board: BoardId;
  readonly ok: boolean;
  readonly output: string;
}

export interface Known {
  /** Where to look, or undefined on a system where Anu cannot look yet. */
  readonly system: System | undefined;
  /** On Windows a board without a driver cannot be seen, and the ways out are others. */
  readonly windows?: boolean;
  readonly ports: readonly UsbPort[];
  readonly devices: readonly UsbDevice[];
  /** The boards that have USB numbers of their own, from the installed packs. */
  readonly boards: readonly { readonly vid: number; readonly pid: number; readonly board: BoardId; readonly name: string }[];
  /** The port Anu's own serial monitor has open. */
  readonly monitor: string | undefined;
  readonly evidence: Evidence | undefined;
}

type State = Finding['state'];
const CHECKS = ['cable', 'permission', 'busy', 'chip', 'board', 'wiring'] as const;

/** `maker:kind:board` without the options. */
const plainBoard = (board: BoardId): string => board.split(':').slice(0, 3).join(':');
const family = (board: BoardId): 'avr' | 'esp' | 'other' => (/^[^:]+:avr:/.test(board) ? 'avr' : /^[^:]+:esp(32|8266):/.test(board) ? 'esp' : 'other');

/**
 * What an upload's output says about each check. The avrdude texts are the ones inside avrdude 8.0.0-arduino1 (read
 * from the program on 2026-12-27). The esptool texts are from Espressif's troubleshooting page and have not been
 * seen from a real board here.
 */
export function readUpload(output: string): Partial<Record<(typeof CHECKS)[number], State>> {
  const found: Partial<Record<(typeof CHECKS)[number], State>> = {};
  if (/permission denied/i.test(output)) found.permission = 'problem';
  if (/resource busy|device or resource busy|access is denied|port is busy/i.test(output)) found.busy = 'problem';
  if (/programmer is not responding|not in sync|device not responding|No serial data received|Timed out waiting for packet header|Wrong boot mode detected|Failed to connect to ESP/i.test(output)) found.chip = 'problem';
  if (/expected signature for|double check chip|This chip is .+ not |Wrong --chip argument/i.test(output)) {
    // It answered, so the chip is alive; it is only not the one that was chosen.
    found.chip = 'ok';
    found.board = 'problem';
  }
  return found;
}

/** As far as the system can tell: two boards of the same kind look alike. */
export const sameBoard = (a: UsbPort, b: UsbPort): boolean => a.id === b.id && a.vid === b.vid && a.pid === b.pid && a.place === b.place;

const WIRING: Readonly<Record<ReturnType<typeof family>, string>> = {
  avr: 'Anu cannot see the wires on the real board. If anything is connected to pins 0 and 1 (RX and TX), take it off while uploading: the upload uses these two pins.',
  esp: 'Anu cannot see the wires on the real board. On an ESP board, parts on GPIO 0, 2, 12 or 15 can stop an upload: take them off while uploading. If the upload never starts, hold the BOOT button while it begins.',
  other: 'Anu cannot see the wires on the real board. If the upload fails, take off everything that is connected to the board and try again.',
};

/** Looks at one port, or at the whole computer when no port is chosen. Always answers the six checks in the same order. */
export async function examine(portId: string | null, board: BoardId, known: Known): Promise<Finding[]> {
  const findings = new Map<string, Finding>();
  const say = (check: (typeof CHECKS)[number], state: State, text: string): void => void findings.set(check, { check, state, text });
  const rest = (text: string): Finding[] => CHECKS.map((check) => findings.get(check) ?? { check, state: 'unknown', text });
  const port = portId === null ? undefined : known.ports.find((p) => p.id === portId);

  if (!known.system) return CHECKS.map((check) => ({ check, state: 'unknown', text: 'Anu cannot look for boards on this kind of computer yet.' }));
  if (!port) {
    // A chip that should have made a serial port, and did not.
    const silent = known.devices.filter((device) => !known.ports.some((p) => p.place === device.place) && (bridgeOf(device) !== undefined || known.boards.some((b) => b.vid === device.vid && b.pid === device.pid)));
    if (portId !== null) {
      say('cable', 'problem', 'This port is no longer there. Was the board unplugged? Plug it in again and choose its port.');
      return rest('Not checked, because the port is not there.');
    }
    const [first] = silent;
    const chip = first && bridgeOf(first);
    const name = chip === undefined ? (known.boards.find((b) => b.vid === first?.vid && b.pid === first?.pid)?.name ?? 'a board') : /^[A-Z]/.test(chip) ? `the chip ${chip}` : chip;
    if (first && known.ports.length === 0) {
      say('cable', 'ok', `The cable is fine: the computer sees ${name}.`);
      say(
        'permission',
        'problem',
        (await takenForBraille(first, known.system))
          ? 'The computer sees the board but made no serial port for it. A program for braille displays, brltty, takes this chip on your computer. If nobody here uses a braille display, remove it with "sudo apt remove brltty", then unplug the board and plug it in again.'
          : 'The computer sees the board but made no serial port for it. Unplug it and plug it in again. If that does not help, the system may have no driver for this chip.',
      );
      return rest('Not checked, because the board has no serial port yet.');
    }
    if (known.ports.length === 0 && known.windows) {
      say('cable', 'problem', 'Windows shows no board with a serial port. Push the cable in at both ends. Many USB cables can only charge: try another one. If the board has a chip such as CH340 or CP210x, it may need the driver of that chip.');
      return rest('Not checked, because no board is seen.');
    }
    if (known.ports.length === 0) {
      say('cable', 'problem', 'The computer does not see any board. Push the cable in at both ends. Many USB cables can only charge: try another cable, then another USB socket.');
      return rest('Not checked, because no board is seen.');
    }
    const choose = known.ports.length === 1 ? 'The computer sees one board. Choose its port.' : `The computer sees ${known.ports.length} boards. Choose the port of yours.`;
    say('cable', 'ok', first ? `${choose} It also sees ${name}, which has no serial port.` : choose);
    return rest('Choose a port first.');
  }

  const chip = bridgeOf(port);
  const genuine = known.boards.filter((b) => b.vid === port.vid && b.pid === port.pid);
  const seen = genuine[0]?.name ?? (chip === undefined ? port.product || 'a USB serial device' : /^[A-Z]/.test(chip) ? `the chip ${chip}` : chip);
  say('cable', 'ok', `The cable is fine: the computer sees ${seen} on ${port.id}.`);

  const evidence = known.evidence && sameBoard(known.evidence.port, port) ? known.evidence : undefined;
  const said = evidence && !evidence.ok ? readUpload(evidence.output) : {};

  const allowed = await mayUse(port);
  // Something else that the upload was not allowed to read is not the port's fault.
  if (allowed === 'no' || (said.permission === 'problem' && allowed === 'unknown')) {
    say('permission', 'problem', 'You are not allowed to use this port. Allow it once with "sudo usermod -aG dialout $USER" (on Arch Linux the group is uucp), then log out and log in again.');
  } else if (allowed === 'yes') say('permission', 'ok', 'You are allowed to use this port, and it has a driver.');
  else say('permission', 'unknown', 'Anu could not find out whether you are allowed to use this port.');

  if (known.monitor === port.id) say('busy', 'problem', 'Anu’s own serial monitor has this port open. It is closed by itself when you upload.');
  else if (said.busy === 'problem') say('busy', 'problem', 'Another program had this port open during the last upload. Close every other serial monitor (another editor or a terminal) and try again.');
  else say('busy', 'unknown', 'Anu cannot see whether another program has this port open. Close every other serial monitor (another editor or a terminal) to be sure.');

  if (evidence?.ok || said.chip === 'ok') say('chip', 'ok', evidence?.ok ? 'The chip answered during the last upload.' : 'The chip answered during the last upload, but it is not the chip of the chosen board.');
  else if (said.chip === 'problem') {
    say(
      'chip',
      'problem',
      family(board) === 'esp'
        ? 'The chip did not answer during the last upload. Hold the BOOT button on the board while the upload starts, and let go when it is writing.'
        : 'The chip did not answer during the last upload. Press RESET once and try again. An older Nano needs the board "Arduino Nano" with the old bootloader. A chip without a bootloader cannot be loaded over USB at all.',
    );
  } else say('chip', 'unknown', 'Anu talks to the chip only during an upload, so it does not know yet whether the chip answers.');

  const chosen = plainBoard(board);
  if (said.board === 'problem') say('board', 'problem', 'The chip on this board is not the one of the chosen board. Choose the board that is really connected.');
  else if (genuine.some((b) => b.board === chosen)) say('board', 'ok', `This port says it is ${genuine.find((b) => b.board === chosen)!.name}, which is the chosen board.`);
  else if (genuine.length > 0) say('board', 'problem', `This port says it is ${genuine.map((b) => b.name).join(' or ')}, but another board is chosen. Choose the board that is really connected.`);
  else if (evidence?.ok && plainBoard(evidence.board) === chosen) say('board', 'ok', 'The last upload for this board went through.');
  else say('board', 'unknown', chip === undefined ? 'This port does not say which board it is, so Anu cannot check your choice.' : `Many different boards use ${/^[A-Z]/.test(chip) ? `the chip ${chip}` : chip}, so Anu cannot check that the chosen board is the right one.`);

  say('wiring', 'unknown', WIRING[family(board)]);
  return rest('Not checked.');
}
