// Displays: segments, bars, dots and coloured pixels (many small lights drawn in one go), and the two small screens
// that are painted from what the simulator says they show.
import type { Shown } from '@anu/contract';
import { Color, ExtrudeGeometry, Path, Shape } from 'three';
import { C, css, ledTint } from './colours.ts';
import { PITCH, type Acts, type Ask, type Kit, type Lamps, type Makers } from './kit.ts';
import { flatBoard, pinLabels, screwHole } from './sensors.ts';

/** How far the body of a display stands over the breadboard. */
const FOOT = 0.4;
const THICK = 1.6;
/** How far the digits lean to the right, in radians. */
const SLANT = 0.17;
/** A number that is different when what is shown is different. Cheap enough for every frame. */
function printOf(shown: Shown | null): number {
  if (!shown) return 0.5;
  const dots = shown.dots;
  let sum = dots.length;
  for (let i = 0; i < dots.length; i++) sum = (Math.imul(sum, 31) + (dots[i] ?? 0)) | 0;
  return sum;
}

/** How bright a light of 0 to 255 looks: a dim one is easier to see than its number says. */
const bright = (level: number | undefined): number => ((level ?? 0) / 255) ** 1.3;

/** Paints one light: `base` when it is dark, its colour (0 to 1) the brighter it is. */
function shine(lamps: Lamps, index: number, base: Color, r: number, g: number, b: number): void {
  const dark = 1 - Math.max(r, g, b);
  lamps.paint(index, base.r * dark + r, base.g * dark + g, base.b * dark + b);
}

/** Lights that follow `shown`: one value for each, or three when it is coloured. `coloured`: the part has a `colour` to light in. */
function follow(lamps: Lamps, count: number, ask: Ask, unlit: number, coloured: boolean): Acts {
  const litOf = (of: Ask): number => (coloured ? ledTint(of.text('colour', 'red')) : 0xffffff);
  const on = new Color(litOf(ask));
  const base = new Color(unlit);
  for (let i = 0; i < count; i++) shine(lamps, i, base, 0, 0, 0);
  lamps.done();
  let seen = printOf(null);
  return {
    looks: coloured ? ['colour'] : [],
    live(state) {
      const print = printOf(state.shown);
      if (print === seen) return false;
      seen = print;
      const dots = state.shown?.dots;
      const rgb = state.shown?.colour === true;
      for (let i = 0; i < count; i++) {
        if (!dots) shine(lamps, i, base, 0, 0, 0);
        else if (rgb) shine(lamps, i, base, bright(dots[i * 3]), bright(dots[i * 3 + 1]), bright(dots[i * 3 + 2]));
        else {
          const level = bright(dots[i]);
          shine(lamps, i, base, on.r * level, on.g * level, on.b * level);
        }
      }
      lamps.done();
      return true;
    },
    change(next) {
      on.set(litOf(next));
      // Painted in the new colour the next time it is shown.
      seen = NaN;
      return true;
    },
  };
}

/** The body of an LED display: pale sides and a dark face. Answers the height of the face. */
function block(kit: Kit, w: number, h: number, d: number, x: number, bottom: number, z: number): number {
  kit.box('satin', C.lightGrey, w, h - 0.15, d, x, bottom + (h - 0.15) / 2, z);
  kit.box('matte', C.displayFace, w, 0.15, d, x, bottom + h - 0.075, z);
  return bottom + h;
}

/** The eight lights of one digit, a to g and then the point, around x, z. `eighth`: what its last light is; a clock has a colon after one digit and nothing after the others. */
function digit(lamps: Lamps, x: number, y: number, z: number, wide: number, high: number, thick: number, eighth: 'point' | 'colon' | 'none' = 'point'): void {
  const lean = Math.tan(SLANT);
  const bar = (dz: number): void => void lamps.add(wide - thick * 0.9, 0.1, thick, x - dz * lean, y, z + dz);
  const post = (side: number, dz: number): void => void lamps.add(thick, 0.1, high / 2 - thick * 0.9, x + (side * wide) / 2 - dz * lean, y, z + dz, [0, -SLANT, 0]);
  bar(-high / 2);
  post(1, -high / 4);
  post(1, high / 4);
  bar(high / 2);
  post(-1, high / 4);
  post(-1, -high / 4);
  bar(0);
  const after = x + wide / 2 + thick * 1.6;
  if (eighth === 'point') lamps.add(thick, 0.1, thick, after - (high / 2) * lean, y, z + high / 2);
  else lamps.add(eighth === 'colon' ? thick : 0, 0.1, thick, after + lean * high * 0.2, y, z - high * 0.2);
  if (eighth === 'colon') lamps.also(thick, 0.1, thick, after - lean * high * 0.2, y, z + high * 0.2);
}

/** How many lights a ring or a strip has: the number in its marking. */
const lightsOf = (ask: Ask, or: number): number => Math.min(64, Math.max(1, Number.parseInt(ask.body.marking ?? '', 10) || or));

export const displays: Makers = {
  'seven-segment'(kit, ask) {
    const top = block(kit, ask.long, ask.high, ask.wide, ask.cx, FOOT, ask.cz);
    for (const leg of ask.legs) kit.blade(leg.x, leg.z, FOOT + 0.2);
    const lamps = kit.lamps();
    digit(lamps, ask.cx - ask.long * 0.06, top + 0.02, ask.cz, ask.long * 0.46, ask.wide * 0.62, ask.long * 0.1);
    return follow(lamps, 8, ask, C.off, true);
  },

  bargraph(kit, ask) {
    const top = block(kit, ask.long, ask.high, ask.wide, ask.cx, FOOT, ask.cz);
    for (const leg of ask.legs) kit.blade(leg.x, leg.z, FOOT + 0.2);
    const bars = Math.floor(ask.legs.length / 2) || 10;
    const step = ask.long / bars;
    const lamps = kit.lamps();
    for (let i = 0; i < bars; i++) lamps.add(step * 0.62, 0.1, ask.wide * 0.56, ask.cx + (i - (bars - 1) / 2) * step, top + 0.02, ask.cz);
    return follow(lamps, bars, ask, C.off, true);
  },

  /** Four digits on a small board (TM1637). */
  'four-digits'(kit, ask) {
    const flat = flatBoard(kit, ask, C.pcbBlue);
    const [w, d] = [ask.long * 0.72, ask.wide * 0.58];
    const z = flat.z + ask.wide * 0.08;
    const top = block(kit, w, Math.min(7.2, Math.max(2, ask.high - THICK)), d, flat.x, flat.top, z);
    for (const side of [-1, 1]) for (const end of [-1, 1]) screwHole(kit, flat.x + side * (ask.long / 2 - 2.4), flat.top, flat.z + end * (ask.wide / 2 - 2.4), 1.1);
    const step = w / 4.3;
    const lamps = kit.lamps();
    // The point of the second digit is the colon of the clock.
    for (let i = 0; i < 4; i++) digit(lamps, flat.x + (i - 1.5) * step - step * 0.1, top + 0.02, z, step * 0.5, d * 0.62, step * 0.13, i === 1 ? 'colon' : 'none');
    return follow(lamps, 32, ask, C.off, true);
  },

  /** Eight by eight dots: bare in a breadboard, or on its driver board with the pins out of the far edge. */
  'led-matrix'(kit, ask) {
    const bare = ask.body.mounts !== 'beside' && ask.legs.length > 0;
    const side = Math.min(ask.long, ask.wide);
    const tall = Math.min(8, ask.high);
    let top: number;
    if (bare) {
      top = block(kit, side, ask.high, side, ask.cx, FOOT, ask.cz);
      for (const leg of ask.legs) kit.leg(leg.x, leg.z, FOOT + 0.2);
    } else {
      const gap = Math.max(0.5, ask.high - tall - THICK);
      kit.box('matte', C.pcbBlue, ask.long, THICK, ask.wide, 0, THICK / 2, 0);
      // The two sockets the matrix is pushed into.
      for (const end of [-1, 1]) kit.box('satin', C.black, side * 0.8, gap, 2.5, 0, THICK + gap / 2, end * (side / 2 - 3.8));
      top = block(kit, side, tall, side, 0, THICK + gap, 0);
      const ids = ask.def.pins.map((pin) => pin.id);
      const high = THICK + 1.25;
      kit.box('satin', C.black, ids.length * PITCH, 2.5, 2.5, 0, high, -ask.wide / 2 + 1.25);
      ids.forEach((id, i) => {
        const x = (i - (ids.length - 1) / 2) * PITCH;
        kit.box('metal', C.gold, 0.64, 0.64, 8.5, x, high, -ask.wide / 2 - 1.75);
        kit.pin(id, x, high, -ask.wide / 2 - 5.5);
      });
    }
    const [x, z] = bare ? [ask.cx, ask.cz] : [0, 0];
    const step = side / 8;
    const lamps = kit.lamps();
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) lamps.add(step * 0.74, 0.1, step * 0.74, x + (col - 3.5) * step, top + 0.02, z + (row - 3.5) * step, undefined, true);
    return follow(lamps, 64, ask, C.off, true);
  },

  /** A 0.96 inch OLED module: 128 × 64 dots behind black glass. */
  oled(kit, ask) {
    const flat = flatBoard(kit, ask, C.pcbBlue);
    const { long, wide } = ask;
    const glassZ = flat.z + wide * 0.1;
    kit.box('gloss', C.screenOff, long * 0.98, 1.5, wide * 0.7, flat.x, flat.top + 0.75, glassZ);
    // The flat cable that folds round the near edge.
    kit.box('satin', C.enamel, long * 0.4, 0.3, wide * 0.05, flat.x, flat.top + 0.15, flat.z + wide * 0.475);
    for (const side of [-1, 1]) screwHole(kit, flat.x + side * (long / 2 - 2.2), flat.top, flat.z - wide / 2 + 2.2, 1);
    pinLabels(kit, flat);
    const [dotsWide, dotsHigh] = [128, 64];
    const screen = kit.screen([dotsWide, dotsHigh], long * 0.8, long * 0.4, flat.x, flat.top + 1.52, glassZ - wide * 0.04);
    const image = screen.ctx?.createImageData(dotsWide, dotsHigh) ?? null;
    const [on, off] = [new Color(C.oledOn).convertLinearToSRGB(), new Color(C.screenOff).convertLinearToSRGB()];
    const draw = (shown: Shown | null): void => {
      if (!screen.ctx || !image) return;
      const data = image.data;
      const step = shown?.colour ? 3 : 1;
      for (let y = 0; y < dotsHigh; y++)
        for (let x = 0; x < dotsWide; x++) {
          const at = (y * dotsWide + x) * 4;
          // What is shown is spread over the whole glass, whatever its size.
          const from = shown ? (Math.floor((y * shown.high) / dotsHigh) * shown.wide + Math.floor((x * shown.wide) / dotsWide)) * step : 0;
          const level = shown ? (shown.dots[from] ?? 0) / 255 : 0;
          data[at] = 255 * (off.r + (on.r - off.r) * level);
          data[at + 1] = 255 * (off.g + (on.g - off.g) * level);
          data[at + 2] = 255 * (off.b + (on.b - off.b) * level);
          data[at + 3] = 255;
        }
      screen.ctx.putImageData(image, 0, 0);
      screen.changed();
    };
    draw(null);
    let seen = printOf(null);
    return {
      looks: [],
      live(state) {
        const print = printOf(state.shown);
        if (print === seen) return false;
        seen = print;
        draw(state.shown);
        return true;
      },
    };
  },

  /** A 16 × 2 character LCD: green with dark letters, or blue with white ones when its marking says blue. */
  'lcd-1602'(kit, ask) {
    const { long, wide } = ask;
    // A board higher than the display itself has its adapter (I2C) under it, and lies on that.
    const under = ask.body.mounts === 'beside' ? Math.max(0, ask.high - 14) : 0;
    const flat = flatBoard(kit, ask, C.pcbGreen, long > 60 ? 8 : undefined, under);
    if (under) kit.box('matte', C.pcbBlack, Math.min(42, long * 0.52), under, Math.min(19, wide * 0.53), flat.x - long * 0.2, under / 2, flat.z - wide * 0.2);
    const frame = Math.min(7.4, Math.max(2, ask.high - under - THICK));
    const [frameWide, frameDeep] = [long * 0.89, wide * 0.67];
    const z = flat.z + wide * 0.02;
    kit.box('satin', C.black, frameWide, frame, frameDeep, flat.x, flat.top + frame / 2, z);
    // The metal tabs that hold the frame, and the light at its right end.
    for (const side of [-1, 1]) for (const end of [-1, 1]) kit.box('metal', C.tin, 2.4, 0.3, 1.4, flat.x + side * frameWide * 0.36, flat.top + 0.15, z + end * (frameDeep / 2 + 0.7));
    kit.box('satin', C.white, 2.6, frame * 0.75, wide * 0.5, flat.x + frameWide / 2 + 1.3, flat.top + frame * 0.375, z);
    for (const side of [-1, 1]) for (const end of [-1, 1]) screwHole(kit, flat.x + side * (long / 2 - 2.5), flat.top, flat.z + end * (wide / 2 - 2.5), 1.25);

    // Each dot of a character is DOT wide on the canvas; characters are a dot apart, lines two.
    const DOT = 4;
    const screen = kit.screen([99 * DOT, 22 * DOT], long * 0.806, wide * 0.4, flat.x, flat.top + frame + 0.02, z);
    const blue = /blue/i.test(ask.body.marking ?? '');
    const [backHex, inkHex] = blue ? [C.lcdBlue, C.white] : [C.lcdGreen, C.lcdInk];
    const [back, ink] = [css(backHex), css(inkHex)];
    const cell = `#${new Color(backHex).lerp(new Color(inkHex), 0.09).getHexString()}`;
    const draw = (shown: Shown | null): void => {
      const ctx = screen.ctx;
      if (!ctx) return;
      ctx.globalAlpha = 1;
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, screen.wide, screen.high);
      const cells = !shown || (shown.wide === 80 && shown.high === 16);
      if (cells) {
        ctx.fillStyle = cell;
        for (let i = 0; i < 32; i++) ctx.fillRect((2 + (i % 16) * 6) * DOT, (2 + Math.floor(i / 16) * 10) * DOT, 5 * DOT, 8 * DOT);
      }
      if (shown) {
        // Any other grid is drawn as it comes, as large as fits.
        const size = cells ? DOT : Math.min(screen.wide / shown.wide, screen.high / shown.high);
        const left = cells ? 0 : (screen.wide - size * shown.wide) / 2;
        const upper = cells ? 0 : (screen.high - size * shown.high) / 2;
        ctx.fillStyle = ink;
        for (let y = 0; y < shown.high; y++)
          for (let x = 0; x < shown.wide; x++) {
            const level = shown.dots[y * shown.wide + x] ?? 0;
            if (!level) continue;
            ctx.globalAlpha = level / 255;
            if (cells) ctx.fillRect((2 + x + Math.floor(x / 5)) * DOT, (2 + y + Math.floor(y / 8) * 2) * DOT, DOT * 0.88, DOT * 0.88);
            else ctx.fillRect(left + x * size, upper + y * size, size * 0.88, size * 0.88);
          }
        ctx.globalAlpha = 1;
      }
      screen.changed();
    };
    draw(null);
    let seen = printOf(null);
    return {
      looks: [],
      live(state) {
        const print = printOf(state.shown);
        if (print === seen) return false;
        seen = print;
        draw(state.shown);
        return true;
      },
    };
  },

  /** A ring of coloured lights (WS2812), as many as its marking says. */
  'pixel-ring'(kit, ask) {
    const count = lightsOf(ask, 12);
    const outer = Math.min(ask.long, ask.wide) / 2;
    const band = Math.min(7, outer * 0.38);
    const ring = new Shape().absarc(0, 0, outer, 0, Math.PI * 2, false);
    ring.holes.push(new Path().absarc(0, 0, outer - band, 0, Math.PI * 2, true));
    kit.shape('matte', C.pcbBlack, new ExtrudeGeometry(ring, { depth: THICK, bevelEnabled: false, curveSegments: 40 }), 0, 0, 0, [-Math.PI / 2, 0, 0]);
    const step = (Math.PI * 2) / count;
    const middle = outer - band / 2;
    const size = Math.min(5, band * 0.78, middle * step * 0.8);
    const lamps = kit.lamps();
    for (let i = 0; i < count; i++) {
      // The first light is at the far side; they go round clockwise, seen from above.
      const [x, z] = [Math.sin(i * step) * middle, -Math.cos(i * step) * middle];
      kit.box('satin', C.white, size, 1.4, size, x, THICK + 0.7, z, [0, -i * step, 0]);
      lamps.add(size * 0.72, 0.2, size * 0.72, x, THICK + 1.42, z, [0, -i * step, 0]);
    }
    // Its solder pads, between the lights nearest the viewer.
    const ids = ask.def.pins.map((pin) => pin.id);
    ids.forEach((id, i) => {
      const angle = Math.PI - (i - (ids.length - 1) / 2) * step;
      const [x, z] = [Math.sin(angle) * (outer - band + 1), -Math.cos(angle) * (outer - band + 1)];
      kit.box('metal', C.gold, 1.5, 0.1, 1.4, x, THICK + 0.05, z, [0, -angle, 0]);
      kit.pin(id, x, THICK + 0.1, z);
    });
    return follow(lamps, count, ask, C.ledClear, false);
  },

  /** A stick of coloured lights (WS2812), as many as its marking says. */
  'pixel-strip'(kit, ask) {
    const count = lightsOf(ask, 8);
    const { long, wide } = ask;
    kit.box('matte', C.pcbBlack, long, THICK, wide, 0, THICK / 2, 0);
    const step = long / count;
    const size = Math.min(5, step * 0.8, wide * 0.6);
    const lamps = kit.lamps();
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * step;
      kit.box('satin', C.white, size, 1.4, size, x, THICK + 0.7, -wide * 0.1);
      lamps.add(size * 0.72, 0.2, size * 0.72, x, THICK + 1.42, -wide * 0.1);
    }
    ask.def.pins.forEach((pin, i) => {
      const x = -long / 2 + 1.6 + i * PITCH;
      kit.box('metal', C.gold, 1.7, 0.1, 1.3, x, THICK + 0.05, wide / 2 - 0.9);
      kit.pin(pin.id, x, THICK + 0.1, wide / 2 - 0.9);
    });
    return follow(lamps, count, ask, C.ledClear, false);
  },
};
