// What a frame says of the parts that show something, turn or make a sound.
import type { Frame, NetPart, PartId, Shown } from '@anu/contract';
import { ActiveBuzzer, Lcd1602I2c, Max7219, Motor, Pixels, Servo, Sounder, Ssd1306, Stepper, Tm1637, type LcdReading, type SimResult } from '../vendor/bredbord/index.js';

type Paint = (dots: Uint8Array, id: PartId, result: SimResult) => void;
interface Screen {
  readonly wide: number;
  readonly high: number;
  readonly colour?: true;
  readonly paint: Paint;
}

const FULL = 255;
/** An LED's light doubles with its current, and the number of a dot on a screen does not: this is the usual step between them. */
const SCREEN = 1 / 2.2;
/** What a common 12 mm active buzzer beeps at, hertz. */
const BEEP_HZ = 2300;

/** One dot for each light of a part whose lights the engine works out one by one. */
const lights: Paint = (dots, id, { segments }) => segments.get(id)?.forEach((light, i) => (dots[i] = FULL * light.brightness));

/** Fifteen gaps between the characters are left out: 80 × 16 dots. */
function characters(dots: Uint8Array, reading: LcdReading | undefined): void {
  if (!reading) return;
  const [on, off] = [FULL * reading.contrast, FULL * reading.ghost];
  reading.dots.forEach((five, i) => {
    for (let k = 0; k < 5; k++) dots[5 * i + k] = (five >> (4 - k)) & 1 ? Math.max(on, off) : off;
  });
}

const pixels: Paint = (dots, id, { modules }) => {
  const strip = modules.get(id);
  if (!(strip instanceof Pixels)) return;
  const [red, others] = strip.dim;
  strip.colors.forEach((value, i) => (dots[i] = FULL * ((value / FULL) * (i % 3 ? others : red)) ** SCREEN));
};

/** By our type of part. */
const SCREENS: Readonly<Record<string, Screen>> = {
  'seven-segment': { wide: 8, high: 1, paint: lights },
  bargraph: { wide: 10, high: 1, paint: lights },
  'led-rgb': { wide: 1, high: 1, colour: true, paint: lights },
  'pixel-strip': { wide: 8, high: 1, colour: true, paint: pixels },
  'pixel-ring': { wide: 16, high: 1, colour: true, paint: pixels },
  'lcd-1602': { wide: 80, high: 16, paint: (dots, id, { lcds }) => characters(dots, lcds.get(id)) },
  'lcd-1602-i2c': {
    wide: 80,
    high: 16,
    paint: (dots, id, { modules }) => {
      const lcd = modules.get(id);
      if (lcd instanceof Lcd1602I2c) characters(dots, lcd.reading());
    },
  },
  'oled-ssd1306': {
    wide: 128,
    high: 64,
    paint: (dots, id, { modules }) => {
      const oled = modules.get(id);
      if (!(oled instanceof Ssd1306) || !oled.glow) return;
      const bright = FULL * oled.glow;
      for (let i = 0; i < dots.length; i++) if (oled.lit(i % 128, i >> 7)) dots[i] = bright;
    },
  },
  'led-matrix': {
    wide: 8,
    high: 8,
    paint: (dots, id, { modules }) => {
      const matrix = modules.get(id);
      if (matrix instanceof Max7219) for (let i = 0; i < 64; i++) if ((matrix.rows[i >> 3]! >> (7 - (i & 7))) & 1) dots[i] = FULL * matrix.level;
    },
  },
  'four-digits': {
    wide: 32,
    high: 1,
    paint: (dots, id, { modules }) => {
      const clock = modules.get(id);
      if (clock instanceof Tm1637) for (let i = 0; i < 32; i++) if ((clock.shown[i >> 3]! >> (i & 7)) & 1) dots[i] = FULL * clock.level;
    },
  },
};

/** What each part with a display shows. Without power it is dark. */
export function shownBy(parts: readonly NetPart[], result: SimResult): Shown[] {
  return parts.flatMap(({ id, type }): Shown[] => {
    const screen = Object.hasOwn(SCREENS, type) ? SCREENS[type] : undefined;
    if (!screen) return [];
    const { wide, high, colour, paint } = screen;
    const dots = new Uint8Array(wide * high * (colour ? 3 : 1));
    paint(dots, id, result);
    return [{ part: id, wide, high, dots, ...(colour && { colour }) }];
  });
}

/** How bright the light behind a character LCD is, 0 to 1. Undefined: the part has none. */
export function backlight({ id, type }: NetPart, { modules, segments }: SimResult): number | undefined {
  if (type === 'lcd-1602') return segments.get(id)?.[0]?.brightness;
  const lcd = modules.get(id);
  return lcd instanceof Lcd1602I2c ? lcd.glow : undefined;
}

/** How far the parts that turn have turned. One that has lost its power stays where it was: `before` remembers that. */
export function turnedBy(parts: readonly NetPart[], result: SimResult, before: Map<PartId, number>): Frame['turned'] {
  if (!result.modules.size && !before.size) return [];
  return parts.flatMap(({ id }) => {
    const state = result.modules.get(id);
    if (state instanceof Servo) before.set(id, state.angle);
    else if (state instanceof Stepper) before.set(id, state.degrees);
    else if (state instanceof Motor) before.set(id, 360 * state.turns);
    const degrees = before.get(id);
    return degrees === undefined ? [] : [{ part: id, degrees }];
  });
}

/** Which parts make a sound now, and which. */
export function soundsOf(parts: readonly NetPart[], result: SimResult, time: number): NonNullable<Frame['sounds']> {
  if (!result.modules.size) return [];
  return parts.flatMap(({ id }) => {
    const state = result.modules.get(id);
    if (state instanceof ActiveBuzzer) return state.beeping ? [{ part: id, hz: BEEP_HZ, loud: 1 }] : [];
    const tone = state instanceof Sounder ? state.tone(time) : null;
    return tone ? [{ part: id, ...tone }] : [];
  });
}
