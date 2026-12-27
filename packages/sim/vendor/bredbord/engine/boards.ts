// The microcontroller boards: what each is called, which of its header pins are which, and what it takes and gives
// when it comes to power.

import { NANO_PIN_NAMES, type PartDef } from './parts';
import { NANO_POWER } from './sim/nano';

export interface Board {
  /** As in "the Nano". */
  name: string;
  /** Header pin names, pin 1 first; some have a second after a slash. */
  pins: readonly string[];
  /** Header pins that give 5 V and 3.3 V while it's plugged in, and its grounds. */
  v5: number;
  v3: number;
  gnd: readonly number[];
  /** The most its 3.3 V regulator gives out, amps. */
  amps3: number;
  /** Where to power it from without its USB, and with what. */
  feed: { pin: number; volts: string };
  /** The pin a circuit's + rail is wired to. */
  plus: number;
  /** Which pins are I/O, and which of those can read a voltage. */
  io: RegExp;
  analog: RegExp;
  /** The most its pins stand, volts, for one that isn't made for 5 V; its reset pin is one of those. */
  most?: number;
  reset?: RegExp;
}

export type BoardKind = 'nano';

export const BOARDS: Readonly<Record<BoardKind, Board>> = {
  nano: {
    name: 'Nano',
    pins: NANO_PIN_NAMES,
    v5: NANO_POWER.v5,
    v3: NANO_POWER.v3,
    gnd: NANO_POWER.gnd,
    amps3: 0.05,
    feed: { pin: NANO_POWER.vin, volts: '7 to 12 V' },
    plus: NANO_POWER.v5,
    io: /^[DA]\d/,
    analog: /^A\d/,
  },
};

export const isBoard = (kind: string | undefined): kind is BoardKind => !!kind && Object.hasOwn(BOARDS, kind);

/** What's known of a board, or null for a part that isn't one. */
export const boardOf = (def: PartDef | undefined): Board | null => (isBoard(def?.kind) ? BOARDS[def.kind] : null);

/** A pin's name in a sentence. */
export const pinOf = (board: Board, pin: number): string => board.pins[pin - 1].split('/')[0];
