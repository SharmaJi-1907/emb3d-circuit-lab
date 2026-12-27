// Boards that only feed a circuit: no program runs in them inside Anu yet. Everything about them is worked out from their data in
// packages/boards, so nothing is written down twice. What their supply does is in packages/sim/src/boards/wiring.ts.
import { BOARDS } from '@anu/boards';
import type { BoardPin, Leg, PartDef, PinDef, Source } from '@anu/contract';
import { drawn, usb, type Pin } from './boards.ts';

interface Wiring {
  /** Its id in packages/boards. */
  readonly board: string;
  readonly type: string;
  /** Written on the symbol. */
  readonly title: string;
  readonly prefix: string;
  readonly words: readonly string[];
  /** How many of the board's first pins are used. Without it: all in the two long rows. */
  readonly first?: number;
  /** It lies next to the breadboard: its pins are holes for wires. */
  readonly beside?: true;
  readonly noUsb?: true;
}

const LIST: readonly Wiring[] = [
  { board: 'leonardo', type: 'arduino-leonardo', title: 'LEONARDO', prefix: 'LEO', words: ['arduino', 'leonardo', 'atmega32u4', 'keyboard', 'mouse'], beside: true },
  { board: 'micro', type: 'arduino-micro', title: 'MICRO', prefix: 'MICRO', words: ['arduino', 'micro', 'atmega32u4', 'pro micro', 'keyboard'] },
  { board: 'uno-r4-minima', type: 'arduino-uno-r4', title: 'UNO R4', prefix: 'UNO', words: ['arduino', 'r4', 'minima', 'ra4m1', 'renesas'], beside: true },
  { board: 'pro-mini', type: 'arduino-pro-mini', title: 'PRO MINI', prefix: 'MINI', words: ['arduino', 'pro', 'mini', 'atmega328p', 'sparkfun'], noUsb: true },
  { board: 'esp32-s3-devkitc-1', type: 'esp32-s3-devkitc-1', title: 'ESP32-S3', prefix: 'ESP', words: ['esp32', 's3', 'espressif', 'devkitc', 'wifi', 'bluetooth'] },
  { board: 'esp32-c3-devkitm-1', type: 'esp32-c3-devkitm-1', title: 'ESP32-C3', prefix: 'ESP', words: ['esp32', 'c3', 'espressif', 'devkitm', 'wifi', 'bluetooth', 'risc-v'] },
  { board: 'nodemcu-v2', type: 'nodemcu-v2', title: 'NODEMCU', prefix: 'ESP', words: ['esp8266', 'nodemcu', 'esp-12e', 'amica', 'wifi'] },
  { board: 'd1-mini', type: 'd1-mini', title: 'D1 MINI', prefix: 'ESP', words: ['esp8266', 'wemos', 'lolin', 'd1', 'mini', 'wifi'] },
  { board: 'xiao-esp32c3', type: 'xiao-esp32c3', title: 'XIAO C3', prefix: 'XIAO', words: ['seeed', 'xiao', 'esp32', 'c3', 'wifi', 'bluetooth', 'small'] },
  { board: 'xiao-rp2040', type: 'xiao-rp2040', title: 'XIAO', prefix: 'XIAO', words: ['seeed', 'xiao', 'rp2040', 'small'] },
  { board: 'picow', type: 'pico-w', title: 'PICO W', prefix: 'PICO', words: ['raspberry', 'pi', 'pico', 'w', 'rp2040', 'wifi', 'bluetooth'] },
  { board: 'pico2', type: 'pico-2', title: 'PICO 2', prefix: 'PICO', words: ['raspberry', 'pi', 'pico', '2', 'rp2350'] },
  { board: 'pico2w', type: 'pico-2-w', title: 'PICO 2 W', prefix: 'PICO', words: ['raspberry', 'pi', 'pico', '2', 'w', 'rp2350', 'wifi', 'bluetooth'] },
  { board: 'teensy40', type: 'teensy-40', title: 'TEENSY', prefix: 'TEENSY', words: ['teensy', 'pjrc', 'imxrt1062', 'cortex-m7', 'fast'] },
  { board: 'bluepill', type: 'blue-pill', title: 'STM32', prefix: 'STM', words: ['stm32', 'bluepill', 'blue pill', 'f103', 'stm32f103c8t6'] },
  { board: 'blackpill', type: 'black-pill', title: 'STM32', prefix: 'STM', words: ['stm32', 'blackpill', 'black pill', 'f411', 'weact', 'stm32f411ceu6'] },
  { board: 'nucleo-f401re', type: 'nucleo-f401re', title: 'NUCLEO', prefix: 'STM', words: ['stm32', 'nucleo', 'st', 'f401', 'stm32f401re'], first: 32, beside: true },
];

const PITCH = 2.54;
const model = (w: Wiring): Source => ({
  for: `model only: ${w.noUsb ? 'the board gives its circuit what its own supply pins get' : 'USB holds the 5 V pins at 5 V and gives up to 500 mA'}. The regulators are simulated as an LD1117V33 (an RT6150B on the Pico boards) and an L7805. All other pins float, and the board itself takes no current`,
  title: 'The simulator engine (Bredbord)',
});

const usable = (p: BoardPin): boolean => p.functions[0] !== 'not connected';

/** The two long rows of a board, each from the top. */
function columns(pins: readonly BoardPin[]): readonly [BoardPin[], BoardPin[]] {
  const byX = new Map<number, BoardPin[]>();
  for (const p of pins) byX.set(p.x, [...(byX.get(p.x) ?? []), p]);
  const longest = [...byX].sort(([, m], [, n]) => n.length - m.length).slice(0, 2);
  const [a, b] = longest.sort(([x], [other]) => x - other).map(([, row]) => row.sort((p, q) => p.y - q.y));
  if (!a || !b) throw new Error('A board needs two rows of pins');
  return [a, b];
}

/** Some pins are there twice, such as SDA beside AREF and again as pin 2. The part has them once. */
const twinOf = (p: BoardPin, all: readonly BoardPin[]): BoardPin => (/^(sda|scl|reset2)$/.test(p.id) ? all.find((o) => o !== p && o.chip === p.chip) : undefined) ?? p;

const ROLES: Readonly<Record<BoardPin['kind'], NonNullable<PinDef['role']>>> = { power: 'power', ground: 'ground', control: 'input', digital: 'both', analog: 'both', other: 'both' };
const roleOf = (p: BoardPin): NonNullable<PinDef['role']> => (p.functions.includes('input only') || (p.kind === 'analog' && p.amps === 0) ? 'input' : ROLES[p.kind]);

function named(p: BoardPin): Pin {
  const chip = /^gp(io)?\d+$/.test(p.id) ? p.id.toUpperCase() : p.chip;
  const more = p.kind === 'power' ? p.functions[0] : chip;
  const what = p.functions.join(', ');
  const same = more === undefined || more.toUpperCase() === p.name.toUpperCase();
  return [p.id, p.name, same ? p.name : `${p.name} (${more})`, `${what.charAt(0).toUpperCase()}${what.slice(1)}.${p.warning ? ` ${p.warning}` : ''}`];
}

function partOf(w: Wiring): PartDef {
  const board = BOARDS.find((b) => b.id === w.board);
  if (!board) throw new Error(`There is no board ${w.board}`);
  const all = board.pins.slice(0, w.first);
  const [left, right] = columns(all);
  const both = [...left, ...right];
  const top = Math.min(...both.map((p) => p.y));
  const hole = (p: BoardPin): number => Math.round((p.y - top) / PITCH);

  // The symbol has the USB socket at its top, so a board with it at the bottom is turned round.
  const plug = board.solids.find((s) => /USB socket/.test(s.name ?? ''));
  const turned = plug !== undefined && plug.at[1] > board.size[1] / 2;
  const last = Math.max(...both.map(hole));
  const kept = both.filter((p) => usable(p) && twinOf(p, all) === p);
  const side = (row: readonly BoardPin[]): (Pin | null)[] => {
    const places: (Pin | null)[] = Array.from({ length: last + 1 }, () => null);
    for (const p of row) if (kept.includes(p)) places[turned ? last - hole(p) : hole(p)] = named(p);
    return places;
  };
  const { pins, symbol } = drawn(
    w.title,
    kept.map((p) => p.id),
    side(turned ? right : left),
    side(turned ? left : right),
  );
  const roles = new Map(kept.map((p) => [p.id, roleOf(p)]));

  // The top of the board to the left, so its first pin is at the near left, as on every part over the gap.
  const across = Math.round(((right[0]?.x ?? 0) - (left[0]?.x ?? 0)) / PITCH);
  const legs = w.beside ? [] : both.filter(usable).map((p): Leg => ({ pin: twinOf(p, all).id, col: hole(p), row: left.includes(p) ? 0 : across }));
  // To a tenth of a millimetre: sums leave tails.
  const high = Math.round(10 * Math.max(...board.solids.map((s) => (s.z ?? 0) + s.height))) / 10;
  return {
    type: w.type,
    name: board.name,
    category: 'board',
    about: `${board.about} Here it is for wiring only: it feeds your circuit, but no program runs in it yet.`,
    words: [...w.words, 'board', 'microcontroller', 'mcu'],
    prefix: w.prefix,
    pins: pins.map((p) => ({ ...p, role: roles.get(p.id) ?? 'both' })),
    // Its own light would never be lit, so it is not drawn. Neither is a USB socket (the second shape) that is not there.
    symbol: symbol.filter((s, i) => !('circle' in s) && !('text' in s && s.text === 'L') && !(w.noUsb && i === 1)),
    body: { shape: 'board', mounts: w.beside ? 'beside' : 'gap', legs, size: [board.size[1], board.size[0], high] },
    props: w.noUsb ? [] : usb,
    board: board.id,
    trust: 'model-only',
    page: board.page,
    sources: [...board.sources, model(w)],
  };
}

export const boardsWiring: readonly PartDef[] = LIST.map(partOf);
