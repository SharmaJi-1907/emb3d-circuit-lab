// Sensors: the light and heat resistors, the distance, movement, damp and remote-control sensors, and any small
// breakout board. The helpers for a small board with a row of pins are here too; the displays use them as well.
import { SphereGeometry } from 'three';
import { C, css } from './colours.ts';
import { LEG, PITCH, unitRod, UPRIGHT, type Ask, type Kit, type LegPlace, type Makers } from './kit.ts';

/** The plastic of a pin strip: how high a board stands over the breadboard, and how high the strip is on a board. */
const STRIP = 2.5;
/** The pins of a strip above its plastic. */
const PIN_UP = 6;
/** From a row of pins to the edge of its board. */
const EDGE = 1.9;
const THICK = 1.6;
const SQUARE = 0.64;

/** A small board that lies flat: where its middle and its top are, and where its pins stand. */
export interface Flat {
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly pins: readonly LegPlace[];
}

/**
 * A small board lying flat with its pins along the far edge, so what is on it reads from the viewer.
 * In a breadboard it stands on a pin strip at its legs. Beside it, it lies on the table with its pins up, for wires.
 * `inset`: from the left edge to the first pin, when the row is not in the middle. `under`: how high it lies over the table, on what is under it.
 */
export function flatBoard(kit: Kit, ask: Ask, colour: number, inset?: number, under = 0): Flat {
  const { long, wide } = ask;
  if (ask.body.mounts !== 'beside' && ask.legs.length) {
    const left = Math.min(...ask.legs.map((leg) => leg.x));
    const oneRow = ask.legs.every((leg) => Math.abs(leg.z - ask.cz) < 0.01);
    const x = inset === undefined ? ask.cx : left - inset + long / 2;
    const z = oneRow ? ask.cz - EDGE + wide / 2 : ask.cz;
    const top = STRIP + THICK;
    kit.box('matte', colour, long, THICK, wide, x, STRIP + THICK / 2, z);
    for (const leg of ask.legs) {
      kit.box('satin', C.black, PITCH, STRIP, PITCH, leg.x, STRIP / 2, leg.z);
      kit.box('metal', C.gold, SQUARE, LEG + top + 0.5, SQUARE, leg.x, (top + 0.5 - LEG) / 2, leg.z);
      kit.rod('metal', C.tin, 0.8, 0.45, leg.x, top + 0.2, leg.z, { top: 0.4, sides: 10 });
    }
    return { x, z, top, pins: ask.legs };
  }
  const ids = ask.def.pins.map((pin) => pin.id);
  const step = inset === undefined ? Math.min(PITCH, (long - 2) / Math.max(1, ids.length)) : PITCH;
  const from = inset === undefined ? (-(ids.length - 1) * step) / 2 : -long / 2 + inset;
  const z = -wide / 2 + EDGE;
  const top = under + THICK;
  kit.box('matte', colour, long, THICK, wide, 0, top - THICK / 2, 0);
  kit.box('satin', C.black, ids.length * step, STRIP, STRIP, from + ((ids.length - 1) * step) / 2, top + STRIP / 2, z);
  const pins = ids.map((pin, i) => ({ pin, x: from + i * step, z }));
  for (const { pin, x } of pins) {
    kit.box('metal', C.gold, SQUARE, STRIP + PIN_UP, SQUARE, x, top + (STRIP + PIN_UP) / 2, z);
    kit.pin(pin, x, top + STRIP + PIN_UP, z);
  }
  return { x: 0, z: 0, top, pins };
}

/** The names of the pins printed in white on the board, in front of each pin. */
export function pinLabels(kit: Kit, flat: Flat): void {
  const [first, last] = [flat.pins[0], flat.pins[flat.pins.length - 1]];
  if (!first || !last || last.x <= first.x || flat.pins.some((pin) => pin.z !== first.z)) return;
  const count = flat.pins.length;
  const step = (last.x - first.x) / (count - 1);
  kit.paint(
    step * count,
    1.3,
    (first.x + last.x) / 2,
    flat.top + 0.02,
    first.z + 2.3,
    (ctx, wide, high) => {
      ctx.fillStyle = css(C.silk);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${high * 0.8}px sans-serif`;
      flat.pins.forEach((pin, i) => ctx.fillText(pin.pin.toUpperCase(), ((i + 0.5) * wide) / count, high / 2, (wide / count) * 0.9));
    },
    undefined,
    40,
  );
}

/** A hole for a screw: a tinned ring around a dark middle. */
export function screwHole(kit: Kit, x: number, top: number, z: number, r = 1.5): void {
  kit.rod('metal', C.tin, r * 1.45, 0.04, x, top + 0.02, z);
  kit.rod('matte', C.epoxyDark, r, 0.05, x, top + 0.03, z);
}

interface Standing {
  readonly kit: Kit;
  readonly legs: readonly LegPlace[];
  /** The middle of the legs. */
  readonly x: number;
  readonly z: number;
}

/** A part that stands on its legs. Beside the breadboard it stands on the table in the same way, its legs in a row. */
function stand(kit: Kit, ask: Ask): Standing {
  if (ask.body.mounts !== 'beside' && ask.legs.length) return { kit, legs: ask.legs, x: ask.cx, z: ask.cz };
  const ids = ask.def.pins.map((pin) => pin.id);
  const legs = ids.map((pin, i) => ({ pin, x: (i - (ids.length - 1) / 2) * PITCH, z: 0 }));
  const raised = kit.frame(0, LEG, 0);
  for (const leg of legs) raised.pin(leg.pin, leg.x, 0, leg.z);
  return { kit: raised, legs, x: 0, z: 0 };
}

const NOTHING_CHANGES = { looks: [] } as const;

export const sensors: Makers = {
  photoresistor(kit, ask) {
    const s = stand(kit, ask);
    // The head is 2 mm thick. Data that gives only the head has it a little over the board; else `high` is its top.
    const head = Math.min(2, ask.high);
    const [rx, rz, under] = [ask.long / 2, ask.wide / 2, ask.high > 3 ? ask.high - head : 2.5];
    const top = under + head;
    for (const leg of s.legs) s.kit.leg(leg.x, leg.z, under + 0.2);
    s.kit.shape('gloss', C.cream, unitRod(), s.x, under + head / 2, s.z, undefined, [rx, head, rz]);
    s.kit.shape('gloss', C.cds, unitRod(), s.x, top + 0.03, s.z, undefined, [rx * 0.9, 0.06, rz * 0.9]);
    // The track of light-sensitive stuff that winds across the top.
    s.kit.paint(rx * 1.6, rz * 1.6, s.x, top + 0.08, s.z, (ctx, wide, high) => {
      const turns = 7;
      ctx.strokeStyle = css(C.cream);
      ctx.lineWidth = wide * 0.045;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(wide * 0.12, high * 0.22);
      for (let i = 0; i < turns; i++) {
        const y = high * (i % 2 ? 0.78 : 0.22);
        ctx.lineTo(wide * (0.12 + (0.76 * i) / (turns - 1)), y);
        if (i < turns - 1) ctx.lineTo(wide * (0.12 + (0.76 * (i + 1)) / (turns - 1)), y);
      }
      ctx.stroke();
    });
    return NOTHING_CHANGES;
  },

  thermistor(kit, ask) {
    const s = stand(kit, ask);
    const [r, under] = [ask.long / 2, 3.2];
    const middle = under + ask.high / 2;
    for (const leg of s.legs)
      s.kit.wire('metal', C.tin, [[leg.x, -LEG, leg.z], [leg.x, under - 1.2, leg.z], [s.x + Math.sign(leg.x - s.x) * r * 0.35, middle - r * 0.3, s.z]], 0.2);
    s.kit.ball('gloss', C.epoxy, r, s.x, middle, s.z, [1, ask.high / ask.long, ask.wide / ask.long]);
    return NOTHING_CHANGES;
  },

  /** HC-SR04: the board stands upright behind its bent pins and looks at the viewer with its two "eyes". */
  ultrasonic(kit, ask) {
    const s = stand(kit, ask);
    const k = s.kit;
    const [w, h] = [ask.long, ask.high];
    const pinHigh = 3.2;
    const back = s.z - 3.5;
    const front = back + THICK / 2;
    const [bottom, middle] = [pinHigh - 1.6, pinHigh - 1.6 + h / 2];
    k.box('matte', C.pcbBlue, w, h, THICK, s.x, middle, back);
    k.box('satin', C.black, s.legs.length * PITCH, STRIP, STRIP, s.x, pinHigh, front + STRIP / 2);
    for (const leg of s.legs) k.wire('metal', C.gold, [[leg.x, -LEG, leg.z], [leg.x, pinHigh - 0.7, leg.z], [leg.x, pinHigh, leg.z - 0.6], [leg.x, pinHigh, back - 1.6]], 0.3);
    const [eye, deep] = [Math.min(h * 0.4, w * 0.18), Math.max(4, ask.wide - 3)];
    for (const side of [-1, 1]) {
      const x = s.x + side * w * 0.29;
      k.rod('metal', C.steel, eye, deep, x, middle + h * 0.04, front + deep / 2, { along: 'z' });
      k.rod('matte', C.black, eye * 0.86, 0.3, x, middle + h * 0.04, front + deep, { along: 'z' });
      k.rod('matte', C.mesh, eye * 0.78, 0.3, x, middle + h * 0.04, front + deep + 0.06, { along: 'z' });
      k.rod('matte', C.grey, eye * 0.2, 0.3, x, middle + h * 0.04, front + deep + 0.12, { along: 'z' });
    }
    // The crystal between the eyes, and the chips on the back.
    const crystal = Math.min(8, w * 0.17);
    k.box('metal', C.steel, crystal - 3, 3, 3.2, s.x, bottom + h * 0.72, front + 1.6);
    for (const side of [-1, 1]) k.rod('metal', C.steel, 1.5, 3.2, s.x + (side * (crystal - 3)) / 2, bottom + h * 0.72, front + 1.6, { along: 'z' });
    k.box('matte', C.epoxy, w * 0.2, h * 0.2, 1.5, s.x - w * 0.2, middle, back - THICK / 2 - 0.75);
    k.box('matte', C.epoxy, w * 0.2, h * 0.2, 1.5, s.x + w * 0.2, middle, back - THICK / 2 - 0.75);
    const marking = ask.body.marking ?? ask.def.name;
    k.paint(
      w,
      h,
      s.x,
      middle,
      front + 0.02,
      (ctx, wide, high) => {
        const perMm = wide / w;
        ctx.fillStyle = css(C.silk);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${high * 0.1}px sans-serif`;
        ctx.fillText(marking, wide / 2, high * 0.1, wide * 0.3);
        ctx.font = `600 ${high * 0.065}px sans-serif`;
        for (const leg of s.legs) ctx.fillText(leg.pin.toUpperCase(), wide / 2 + (leg.x - s.x) * perMm, high * 0.74, PITCH * perMm * 0.92);
        ctx.font = `600 ${high * 0.09}px sans-serif`;
        ctx.fillText('T', wide * 0.045, high * 0.9);
        ctx.fillText('R', wide * 0.955, high * 0.9);
      },
      UPRIGHT,
    );
    return NOTHING_CHANGES;
  },

  /** HC-SR501: a flat board under a white dome of many small lenses. */
  pir(kit, ask) {
    const beside = ask.body.mounts === 'beside' || !ask.legs.length;
    const { long, wide } = ask;
    const side = Math.min(long, wide) * 0.96;
    const room = long - side;
    let [x, z, top] = [0, 0, THICK];
    if (beside) {
      // On the table its pins stand up along the left edge, where the dome leaves room for them and for wires.
      const ids = ask.def.pins.map((pin) => pin.id);
      const px = -long / 2 + EDGE;
      kit.box('matte', C.pcbGreen, long, THICK, wide, 0, THICK / 2, 0);
      kit.box('satin', C.black, STRIP, STRIP, ids.length * PITCH, px, THICK + STRIP / 2, 0);
      ids.forEach((id, i) => {
        const pz = (i - (ids.length - 1) / 2) * PITCH;
        kit.box('metal', C.gold, SQUARE, STRIP + PIN_UP, SQUARE, px, THICK + (STRIP + PIN_UP) / 2, pz);
        kit.pin(id, px, THICK + STRIP + PIN_UP, pz);
      });
    } else ({ x, z, top } = flatBoard(kit, ask, C.pcbGreen));
    const pushed = beside && room > 7;
    const domeX = pushed ? x + room / 2 - 0.3 : x;
    const seat = 3.5;
    kit.box('satin', C.dome, side, seat, side, domeX, top + seat / 2, z);
    const dome = new SphereGeometry(side / 2, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
    // Each face gets its own direction, so the lenses show as facets.
    dome.computeVertexNormals();
    kit.shape('gloss', C.dome, dome, domeX, top + seat, z);
    // The two knobs for how long and how far.
    const knob = 3.4;
    const knobX = pushed ? domeX - side / 2 - 0.6 - knob / 2 : x + long / 2 - room / 4;
    if (pushed || room > 2 * knob + 1)
      for (const way of [-1, 1]) {
        const kz = z + way * wide * 0.3;
        kit.box('satin', C.ceramic, knob, 3, knob, knobX, top + 1.5, kz);
        kit.rod('satin', C.cream, knob * 0.32, 0.4, knobX, top + 3.1, kz);
        kit.box('matte', C.charcoal, knob * 0.56, 0.42, knob * 0.12, knobX, top + 3.12, kz, [0, 0.6, 0]);
      }
    return NOTHING_CHANGES;
  },

  /** DHT11 (blue) or DHT22 (white, when the marking says 22): a box with a grid of air slots on legs. */
  dht(kit, ask) {
    const s = stand(kit, ask);
    const marking = ask.body.marking ?? ask.def.name;
    const white = marking.includes('22');
    const [w, h, d, under] = [ask.long, ask.high, ask.wide, 1.4];
    const middle = under + h / 2;
    // The real sensor has four legs. The data names only those that are joined to something, so the row is filled in.
    const [first, last] = [s.legs[0], s.legs[s.legs.length - 1]];
    if (first && last) for (let x = first.x; x < last.x + 0.1; x += PITCH) s.kit.blade(x, first.z, under + 0.2);
    s.kit.box('satin', white ? C.sensorWhite : C.sensorBlue, w, h, d, s.x, middle, s.z);
    // A rim around the front, so the grid sits a little deeper.
    for (const side of [-1, 1]) {
      s.kit.box('satin', white ? C.sensorWhite : C.sensorBlue, 0.7, h, 0.4, s.x + side * (w / 2 - 0.35), middle, s.z + d / 2 + 0.2);
      s.kit.box('satin', white ? C.sensorWhite : C.sensorBlue, w, 0.7, 0.4, s.x, middle + side * (h / 2 - 0.35), s.z + d / 2 + 0.2);
    }
    if (white) s.kit.box('satin', C.sensorWhite, w * 0.45, 4, 1.4, s.x, under + h + 2, s.z - d / 2 + 0.7);
    s.kit.paint(
      w - 1.6,
      h - 1.6,
      s.x,
      middle,
      s.z + d / 2 + 0.03,
      (ctx, wide, high) => {
        const [cols, rows] = white ? [5, 7] : [4, 5];
        const [cell, line] = [wide / cols, (high * 0.74) / rows];
        ctx.fillStyle = css(white ? C.lightGrey : C.pcbBlue);
        for (let row = 0; row < rows; row++)
          for (let col = 0; col < cols; col++) ctx.fillRect((col + 0.14) * cell, high * 0.03 + (row + 0.2) * line, cell * 0.72, line * 0.6);
        ctx.fillStyle = css(white ? C.grey : C.silk);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${high * 0.14}px sans-serif`;
        ctx.fillText(marking, wide / 2, high * 0.89, wide * 0.9);
      },
      UPRIGHT,
    );
    return NOTHING_CHANGES;
  },

  /** A dark body with a round window that looks at the viewer. */
  'ir-receiver'(kit, ask) {
    const s = stand(kit, ask);
    const [w, h, d, under] = [ask.long, ask.high, ask.wide * 0.6, 3];
    for (const leg of s.legs) s.kit.blade(leg.x, leg.z, under + 0.2);
    s.kit.box('gloss', C.epoxy, w, h, d, s.x, under + h / 2, s.z);
    s.kit.ball('gloss', C.epoxyDark, w * 0.34, s.x, under + h * 0.58, s.z + d / 2, [1, 1, (ask.wide * 0.4) / (w * 0.34)]);
    return NOTHING_CHANGES;
  },

  /** Any small breakout board: its chip, a few small parts, its name and the names of its pins. */
  module(kit, ask) {
    const flat = flatBoard(kit, ask, C.pcbBlue);
    const { long, wide } = ask;
    const chip = Math.min(long, wide) * 0.28;
    kit.box('matte', C.epoxy, chip, 0.9, chip, flat.x, flat.top + 0.45, flat.z);
    kit.rod('matte', C.grey, chip * 0.07, 0.03, flat.x - chip * 0.32, flat.top + 0.91, flat.z + chip * 0.32);
    kit.box('matte', C.epoxy, 2.9, 1, 1.4, flat.x + long * 0.3, flat.top + 0.5, flat.z - wide * 0.06);
    for (const side of [-1, 1]) {
      kit.box('satin', C.resistorTan, 1.6, 0.7, 0.8, flat.x + side * chip * 1.1, flat.top + 0.35, flat.z + chip * 0.2);
      kit.box('metal', C.tin, 0.35, 0.72, 0.82, flat.x + side * chip * 1.1 - 0.7, flat.top + 0.36, flat.z + chip * 0.2);
      kit.box('metal', C.tin, 0.35, 0.72, 0.82, flat.x + side * chip * 1.1 + 0.7, flat.top + 0.36, flat.z + chip * 0.2);
      screwHole(kit, flat.x + side * (long / 2 - 2.6), flat.top, flat.z + wide / 2 - 2.6);
    }
    // A board much higher than its chips carries a coin cell in a holder, as clock boards do.
    if (ask.high - flat.top > 4) {
      const r = Math.min(10, wide * 0.4);
      const tall = Math.min(5.2, ask.high - flat.top);
      kit.rod('satin', C.black, r + 1, tall * 0.7, flat.x - long / 2 + r + 2.5, flat.top + tall * 0.35, flat.z + wide * 0.04);
      kit.rod('metal', C.steel, r, tall, flat.x - long / 2 + r + 2.5, flat.top + tall / 2, flat.z + wide * 0.04);
    }
    const marking = ask.body.marking ?? ask.def.name;
    kit.print(marking, long - 11, Math.min(2.4, wide * 0.16), flat.x, flat.top + 0.02, flat.z + wide / 2 - 2.6, { ink: C.silk, size: 0.8 });
    pinLabels(kit, flat);
    return NOTHING_CHANGES;
  },
};
